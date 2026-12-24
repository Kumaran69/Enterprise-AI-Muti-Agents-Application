"""Celery task queue and dead-worker recovery. Only used when REDIS_URL is set.

Start a worker (from backend/):  celery -A app.queue worker --pool=threads --concurrency=4 --loglevel=info
"""
import logging, threading, time
from celery import Celery
from sqlalchemy import func, select, update
from .config import settings
from .db import Approval, Log, Session, Task, User
from .shared import heartbeat, partial, redis
from . import agents

log = logging.getLogger("app.queue")
celery = Celery("enterprise_agent", broker=settings.redis_url or None)
celery.conf.update(task_ignore_result=True, worker_prefetch_multiplier=1, broker_connection_retry_on_startup=True)
MAX_ATTEMPTS = 2


@celery.task(name="run_agent_task")
def run_agent_task(task_id: int, expected_attempt: int):
    mine = expected_attempt + 1
    with heartbeat(f"hb:task:{task_id}"):
        with Session.begin() as s:
            # Atomic claim: a duplicate or stale message matches nothing and is dropped.
            won = s.execute(update(Task).where(Task.id == task_id, Task.status == "running", Task.claimed == False, Task.attempt == expected_attempt)
                            .values(claimed=True, attempt=mine)).rowcount
            if not won:
                return
            task = s.get(Task, task_id)
            user = s.get(User, task.user_id)
            if not user or not user.active:
                task.status, task.answer = "failed", "This account is no longer active."
                return
        agents.run_task(task_id, user, attempt=mine)


def enqueue(task_id: int, expected_attempt: int = 0):
    redis().set(f"queued:{task_id}:{expected_attempt}", 1, ex=settings.requeue_after)
    run_agent_task.apply_async((task_id, expected_attempt), retry=True, retry_policy={"max_retries": 2})


def reap():
    """Find work whose owner died. Retry it once if that is safe, otherwise fail it visibly."""
    r = redis()
    requeue = []
    with Session.begin() as s:
        # A worker reserves messages before it starts them; if it dies, Redis holds those for an hour.
        # So re-send anything that has waited unclaimed for too long. Duplicates lose the atomic claim and are dropped.
        for t in s.scalars(select(Task).where(Task.status == "running", Task.claimed == False)).all():
            if not r.exists(f"queued:{t.id}:{t.attempt}"):
                requeue.append((t.id, t.attempt))
        for t in s.scalars(select(Task).where(Task.status == "running", Task.claimed == True)).all():
            if r.exists(f"hb:task:{t.id}"):
                continue
            actions = s.scalar(select(func.count()).select_from(Approval).where(Approval.task_id == t.id))
            same = (Task.id == t.id, Task.status == "running", Task.claimed == True, Task.attempt == t.attempt)
            if actions == 0 and t.attempt < MAX_ATTEMPTS:
                if s.execute(update(Task).where(*same).values(claimed=False)).rowcount:
                    s.add(Log(task_id=t.id, agent="system", kind="error", message=f"Worker stopped responding during attempt {t.attempt}. Retrying on another worker."))
                    requeue.append((t.id, t.attempt))
            else:
                why = "it had already proposed an action, so it was not repeated automatically" if actions else "it failed twice"
                if s.execute(update(Task).where(*same).values(status="failed", claimed=False, answer=f"The worker running this task stopped, and {why}. Please review and run it again.")).rowcount:
                    s.add(Log(task_id=t.id, agent="system", kind="error", message=f"Worker stopped responding; {why}."))
        for a in s.scalars(select(Approval).where(Approval.status == "processing")).all():
            if not r.exists(f"hb:approval:{a.id}"):
                s.execute(update(Approval).where(Approval.id == a.id, Approval.status == "processing").values(status="failed", result="The server stopped during execution. Check whether the action happened before requesting it again."))
    for task_id, attempt in requeue:
        partial.pop(task_id)
        enqueue(task_id, attempt)


def start_reaper(stop: threading.Event):
    def loop():
        while not stop.wait(5):
            lock = redis().lock("reaper", timeout=30, blocking=False)
            try:
                if lock.acquire():  # one app instance reaps at a time
                    try:
                        reap()
                    finally:
                        lock.release()
            except Exception:
                log.exception("reaper failed; will retry")
    threading.Thread(target=loop, daemon=True, name="reaper").start()
