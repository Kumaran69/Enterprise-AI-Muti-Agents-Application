"""State that must be shared between processes. Redis when REDIS_URL is set, in-memory otherwise."""
import threading, time
from contextlib import contextmanager, nullcontext
from functools import lru_cache
from .config import settings


@lru_cache
def redis():
    import redis as r
    return r.Redis.from_url(settings.redis_url, decode_responses=True, socket_timeout=5, socket_connect_timeout=5)


class Partials:
    """Partially generated answers: written by whichever process runs the task, read by the SSE endpoint."""
    def __init__(self):
        self.local: dict[int, str] = {}
        self.sent: dict[int, float] = {}

    def __setitem__(self, task_id, text):
        if not settings.redis_url:
            self.local[task_id] = text
        elif not text or time.time() - self.sent.get(task_id, 0) > 0.15:  # throttle: not one write per token
            self.sent[task_id] = time.time()
            redis().setex(f"partial:{task_id}", 600, text)

    def get(self, task_id, default=""):
        if not settings.redis_url:
            return self.local.get(task_id, default)
        return redis().get(f"partial:{task_id}") or default

    def pop(self, task_id, default=None):
        if not settings.redis_url:
            return self.local.pop(task_id, default)
        self.sent.pop(task_id, None)
        redis().delete(f"partial:{task_id}")


partial = Partials()


class Cancelled(BaseException):
    """Raised inside a running task when its owner pressed Stop. BaseException so model retries and fallbacks never swallow it."""


class CancelFlags:
    """Stop requests: written by the API process, read by whichever process runs the task."""
    def __init__(self):
        self.local: set[int] = set()

    def request(self, task_id: int):
        if settings.redis_url:
            redis().setex(f"cancel:{task_id}", 3600, 1)
        else:
            self.local.add(task_id)

    def is_set(self, task_id: int) -> bool:
        return bool(redis().exists(f"cancel:{task_id}")) if settings.redis_url else task_id in self.local

    def clear(self, task_id: int):
        if settings.redis_url:
            redis().delete(f"cancel:{task_id}")
        else:
            self.local.discard(task_id)


cancel = CancelFlags()


class LoginLimiter:
    MAX, WINDOW = 5, 300

    def __init__(self):
        self.local: dict[str, list[float]] = {}
        self.lock = threading.Lock()

    def hit(self, key: str) -> bool:
        """Count an attempt. False means the caller is locked out."""
        if settings.redis_url:
            p = redis().pipeline()
            p.set(f"login:{key}", 0, ex=self.WINDOW, nx=True)
            p.incr(f"login:{key}")
            return p.execute()[1] <= self.MAX
        with self.lock:
            recent = [t for t in self.local.get(key, []) if time.time() - t < self.WINDOW]
            if len(recent) >= self.MAX:
                return False
            self.local[key] = recent + [time.time()]
            return True

    def reset(self, key: str):
        if settings.redis_url:
            redis().delete(f"login:{key}")
        else:
            self.local.pop(key, None)

    def clear(self):
        self.local.clear()


logins = LoginLimiter()


@contextmanager
def heartbeat(key: str):
    """Keep `key` alive in Redis for as long as the block runs. A killed process stops refreshing it."""
    if not settings.redis_url:
        yield
        return
    ttl, stop = settings.heartbeat_ttl, threading.Event()
    redis().setex(key, ttl, 1)

    def beat():
        while not stop.wait(ttl / 4):
            try:
                redis().setex(key, ttl, 1)
            except Exception:
                pass

    t = threading.Thread(target=beat, daemon=True)
    t.start()
    try:
        yield
    finally:
        stop.set(); t.join()


def startup_lock():
    """Only one app instance at a time may run migrations and seeding."""
    return redis().lock("startup", timeout=300, blocking_timeout=300) if settings.redis_url else nullcontext()
