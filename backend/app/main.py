import asyncio, json, logging, os, threading, time, uuid
from contextlib import asynccontextmanager
from alembic import command
from alembic.config import Config as AlembicConfig
from fastapi import Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import text
from starlette.concurrency import run_in_threadpool
from pathlib import Path
from typing import Literal
from fastapi import BackgroundTasks, Depends, FastAPI, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import case, delete, func, select, update
from . import agents, rag, shared, tools
from .auth import check_password, current_user, hash_password, make_token, require
from .config import ROOT, settings
from .db import Approval, Document, Log, Session, Task, User
from .seed import bootstrap_admin, seed

log = logging.getLogger("app")
logging.basicConfig(
    level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s"
)
DEFAULT_SECRET = "change-me-to-a-long-random-string-please"


def recover_interrupted():
    """Work that was in flight when the process died can't finish; say so instead of hanging."""
    with Session.begin() as s:
        s.execute(
            update(Task)
            .where(Task.status == "running")
            .values(
                status="failed",
                answer="The server restarted while this task was running. Please run it again.",
            )
        )
        stuck = s.execute(
            update(Approval)
            .where(Approval.status == "processing")
            .values(
                status="failed",
                result="The server restarted during execution. Check whether the action happened before requesting it again.",
            )
        ).rowcount
        if stuck:
            log.warning("%s approval(s) were interrupted mid-execution", stuck)


@asynccontextmanager
async def lifespan(app):
    prod = settings.app_env == "production"
    if prod and (
        settings.jwt_secret == DEFAULT_SECRET or len(settings.jwt_secret) < 32
    ):
        raise RuntimeError(
            "Refusing to start in production: set JWT_SECRET to a random string of 32+ characters"
        )
    distributed = bool(settings.redis_url)
    if distributed and (
        settings.database_url.startswith("sqlite") or not settings.qdrant_url
    ):
        raise RuntimeError(
            "REDIS_URL is set, so DATABASE_URL must be PostgreSQL and QDRANT_URL a Qdrant server: SQLite and embedded Qdrant can't be shared between processes"
        )
    with shared.startup_lock():
        cfg = AlembicConfig()
        cfg.set_main_option(
            "script_location", str(Path(__file__).resolve().parents[1] / "migrations")
        )
        command.upgrade(cfg, "head")
        if not distributed:
            recover_interrupted()  # with Redis, other instances may be mid-task; the reaper handles it
        if prod:
            bootstrap_admin()
        elif settings.seed_demo:
            seed()
        rag.ensure("documents", "doc_id")
        rag.ensure("memory", "user_id")
    stop = threading.Event()
    if distributed:
        from .queue import start_reaper

        start_reaper(stop)
    yield
    stop.set()
    rag.client().close()
    rag.client.cache_clear()


app = FastAPI(
    title="Intelligent Enterprise AI Agent",
    version="1.0.0",
    lifespan=lifespan,
    description="Multi-agent system with RAG, tool calling and human approval.",
)
app.add_middleware(GZipMiddleware, minimum_size=800)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_log(request: Request, call_next):
    rid, t0 = uuid.uuid4().hex[:12], time.time()
    response = await call_next(request)
    response.headers.update(
        {
            "X-Request-ID": rid,
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
        }
    )
    if request.url.path.startswith("/api/"):
        log.info(
            "rid=%s %s %s %s %dms",
            rid,
            request.method,
            request.url.path,
            response.status_code,
            (time.time() - t0) * 1000,
        )
    return response


def row(o):
    return {c.name: getattr(o, c.name) for c in o.__table__.columns}


class Login(BaseModel):
    username: str
    password: str


@app.post("/api/auth/login", tags=["auth"])
def login(body: Login, request: Request):
    key = f"{request.client.host if request.client else '-'}|{body.username.lower()}"
    # Count the attempt before the slow hash check, so parallel guesses can't slip past the limit.
    if not shared.logins.hit(key):
        raise HTTPException(429, "Too many failed attempts. Try again in 5 minutes.")
    with Session() as s:
        u = s.scalar(select(User).where(User.username == body.username))
    if not u or not u.active or not check_password(body.password, u.password_hash):
        raise HTTPException(401, "Wrong username or password")
    shared.logins.reset(key)
    return {"token": make_token(u), "username": u.username, "role": u.role}


class PasswordChange(BaseModel):
    current: str
    new: str = Field(min_length=10, max_length=200)


@app.post("/api/auth/password", tags=["auth"])
def change_password(body: PasswordChange, user: User = Depends(current_user)):
    if not check_password(body.current, user.password_hash):
        raise HTTPException(400, "Current password is wrong")
    with Session.begin() as s:
        u = s.get(User, user.id)
        u.password_hash, u.token_version = hash_password(body.new), u.token_version + 1
    return {"token": make_token(u), "username": u.username, "role": u.role}


class NewUser(BaseModel):
    username: str = Field(min_length=3, max_length=80, pattern=r"^[\w.@-]+$")
    password: str = Field(min_length=10, max_length=200)
    role: Literal["admin", "manager", "employee"]


class UserPatch(BaseModel):
    role: Literal["admin", "manager", "employee"] | None = None
    active: bool | None = None
    password: str | None = Field(None, min_length=10, max_length=200)


def public_user(u: User):
    return {"id": u.id, "username": u.username, "role": u.role, "active": u.active}


@app.get("/api/users", tags=["users"])
def list_users(admin: User = Depends(require("admin"))):
    with Session() as s:
        return [public_user(u) for u in s.scalars(select(User).order_by(User.id))]


@app.post("/api/users", tags=["users"], status_code=201)
def create_user(body: NewUser, admin: User = Depends(require("admin"))):
    with Session.begin() as s:
        if s.scalar(select(User).where(User.username == body.username)):
            raise HTTPException(409, "Username already exists")
        u = User(
            username=body.username,
            role=body.role,
            password_hash=hash_password(body.password),
        )
        s.add(u)
        s.flush()
        return public_user(u)


@app.patch("/api/users/{user_id}", tags=["users"])
def patch_user(user_id: int, body: UserPatch, admin: User = Depends(require("admin"))):
    if user_id == admin.id:
        raise HTTPException(
            400, "Use another admin account to change your own role or status"
        )
    with Session.begin() as s:
        u = s.get(User, user_id)
        if not u:
            raise HTTPException(404, "User not found")
        if body.role is not None:
            u.role = body.role
        if body.active is not None:
            u.active = body.active
        if body.password:
            u.password_hash = hash_password(body.password)
        u.token_version += 1
        return public_user(u)


@app.get("/api/ready", tags=["system"])
def ready():
    checks = {}
    probes = {
        "database": lambda: Session().execute(text("select 1")),
        "qdrant": lambda: rag.client().get_collections(),
    }
    if settings.redis_url:
        probes["redis"] = lambda: shared.redis().ping()
    for name, fn in probes.items():
        try:
            fn()
            checks[name] = "ok"
        except Exception as e:
            log.error("readiness %s: %s", name, e)
            checks[name] = "unavailable"
    return JSONResponse(checks, 200 if set(checks.values()) == {"ok"} else 503)


@app.get("/api/health", tags=["system"])
def health():
    return {"ok": True}


@app.get("/api/documents", tags=["documents"])
def list_documents(user: User = Depends(require("admin", "manager"))):
    docs = rag.visible_documents(user)
    with Session() as s:
        names = (
            dict(
                s.execute(
                    select(User.id, User.username).where(
                        User.id.in_({d.owner_id for d in docs})
                    )
                ).all()
            )
            if docs
            else {}
        )
    return [
        {
            **{k: v for k, v in row(d).items() if k != "path"},
            "owner": names.get(d.owner_id, ""),
        }
        for d in docs
    ]


@app.post("/api/documents", tags=["documents"], status_code=201)
def upload(
    file: UploadFile,
    visibility: Literal["private", "company", "managers"] = Form("private"),
    user: User = Depends(require("admin", "manager")),
):
    name = Path(file.filename or "").name
    ext = Path(name).suffix.lower()
    if ext not in rag.SUPPORTED:
        raise HTTPException(
            400, f"Unsupported file type. Allowed: {', '.join(sorted(rag.SUPPORTED))}"
        )
    data = file.file.read(settings.max_upload_mb * 2**20 + 1)
    if len(data) > settings.max_upload_mb * 2**20:
        raise HTTPException(413, f"File exceeds {settings.max_upload_mb} MB")
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    path = Path(settings.upload_dir) / f"{uuid.uuid4().hex}{ext}"
    path.write_bytes(data)
    with Session.begin() as s:
        doc = Document(
            owner_id=user.id, filename=name, path=str(path), visibility=visibility
        )
        s.add(doc)
    try:
        n = rag.index_document(doc)
    except Exception as e:
        with Session.begin() as s:
            s.delete(s.get(Document, doc.id))
        path.unlink(missing_ok=True)
        raise HTTPException(422, f"Could not process file: {e}")
    with Session.begin() as s:
        s.get(Document, doc.id).chunks = n
    return {"id": doc.id, "filename": name, "chunks": n}


@app.delete("/api/documents/{doc_id}", tags=["documents"], status_code=204)
def remove(doc_id: int, user: User = Depends(require("admin", "manager"))):
    with Session() as s:
        doc = s.get(Document, doc_id)
    if not doc or (user.role != "admin" and doc.owner_id != user.id):
        raise HTTPException(404, "Document not found or not yours")
    rag.delete_document(doc_id)
    with Session.begin() as s:
        s.delete(s.get(Document, doc_id))
    Path(doc.path).unlink(missing_ok=True)


class Ask(BaseModel):
    query: str = Field(min_length=1, max_length=8000)
    conversation_id: str | None = None


@app.post("/api/tasks", tags=["tasks"], status_code=202)
def create_task(body: Ask, bg: BackgroundTasks, user: User = Depends(current_user)):
    with Session.begin() as s:
        active = s.scalar(
            select(func.count())
            .select_from(Task)
            .where(Task.user_id == user.id, Task.status == "running")
        )
        if active >= settings.max_active_tasks_per_user:
            raise HTTPException(
                429, "You already have tasks running. Wait for one to finish."
            )
        t = Task(
            user_id=user.id,
            query=body.query,
            conversation_id=body.conversation_id or uuid.uuid4().hex,
        )
        s.add(t)
    if settings.redis_url:
        from .queue import enqueue

        try:
            enqueue(t.id)
        except Exception:
            log.exception("could not enqueue task %s", t.id)
            with Session.begin() as s:
                s.execute(
                    update(Task)
                    .where(Task.id == t.id)
                    .values(
                        status="failed",
                        answer="The task queue is unavailable. Please try again shortly.",
                    )
                )
            raise HTTPException(
                503, "The task queue is unavailable. Please try again shortly."
            )
    else:
        bg.add_task(agents.run_task, t.id, user)
    return {"id": t.id, "conversation_id": t.conversation_id}


@app.get("/api/tasks", tags=["tasks"])
def list_tasks(user: User = Depends(current_user)):
    with Session() as s:
        rows = s.execute(
            select(
                Task.id, Task.conversation_id, Task.query, Task.status, Task.created_at
            )
            .where(Task.user_id == user.id, Task.deleted == False)
            .order_by(Task.id.desc())
            .limit(100)
        )
        return [
            {
                "id": r.id,
                "conversation_id": r.conversation_id,
                "query": r.query[:160],
                "status": r.status,
                "created_at": r.created_at,
            }
            for r in rows
        ]


@app.get("/api/admin/tasks", tags=["monitoring"])
def admin_list_tasks(admin: User = Depends(require("admin"))):
    """Allow admins to monitor tasks across all users."""
    with Session() as s:
        results = s.execute(
            select(Task, User.username)
            .join(User, User.id == Task.user_id)
            .where(Task.deleted == False)
            .order_by(Task.id.desc())
            .limit(200)
        ).all()

        return [{**row(task), "username": username} for task, username in results]


@app.get("/api/tasks/{task_id}", tags=["tasks"])
def get_task(task_id: int, user: User = Depends(current_user)):
    with Session() as s:
        t = s.get(Task, task_id)
        if (
            not t or t.deleted or (t.user_id != user.id and user.role != "admin")
        ):  # admins can open any task
            raise HTTPException(404, "Task not found")
        logs = [
            row(l)
            for l in s.scalars(
                select(Log).where(Log.task_id == task_id).order_by(Log.id)
            )
        ]
        apps = [
            row(a)
            for a in s.scalars(
                select(Approval)
                .where(Approval.task_id == task_id)
                .order_by(Approval.id)
            )
        ]
    return {**row(t), "logs": logs, "approvals": apps}


@app.post("/api/tasks/{task_id}/cancel", tags=["tasks"])
def cancel_task(task_id: int, user: User = Depends(current_user)):
    """Stop a running task. The agents quit at their next step; whatever was already written stays as the answer."""
    with Session.begin() as s:
        t = s.get(Task, task_id, with_for_update=True)
        if not t or t.deleted or (t.user_id != user.id and user.role != "admin"):
            raise HTTPException(404, "Task not found")
        if t.status != "running":
            return {"id": t.id, "status": t.status}  # already finished
        shared.cancel.request(task_id)
        partial = shared.partial.get(task_id, "")
        t.status, t.claimed = "cancelled", False
        t.answer = (partial.strip() + "\n\n" if partial.strip() else "") + "_Stopped._"
        s.add(
            Log(
                task_id=task_id,
                agent="system",
                kind="decision",
                message=f"Stopped by {user.username}",
            )
        )
    shared.partial.pop(task_id, None)
    return {"id": task_id, "status": "cancelled"}


@app.delete("/api/conversations/{conversation_id}", tags=["tasks"])
def delete_conversation(conversation_id: str, user: User = Depends(current_user)):
    """Delete a conversation: stop anything running, scrub its content and trace, drop it from memory.
    Approval records are kept as the audit trail of actions; pending ones are rejected."""
    with Session.begin() as s:
        q = (
            select(Task)
            .where(Task.conversation_id == conversation_id, Task.deleted == False)
            .with_for_update()
        )
        if user.role != "admin":
            q = q.where(Task.user_id == user.id)
        tasks = list(s.scalars(q))
        if not tasks:
            raise HTTPException(404, "Conversation not found")
        ids = [t.id for t in tasks]
        for t in tasks:
            if t.status == "running":
                shared.cancel.request(t.id)
                t.status = "cancelled"
            t.claimed, t.deleted = False, True
            t.query, t.answer, t.citations, t.plan = "[deleted]", "", [], []
        s.execute(delete(Log).where(Log.task_id.in_(ids)))
        s.execute(
            update(Approval)
            .where(Approval.task_id.in_(ids), Approval.status == "pending")
            .values(
                status="rejected",
                result="Conversation was deleted before review.",
                decided_by=user.username,
            )
        )
    for i in ids:
        shared.partial.pop(i, None)
    try:
        rag.forget(ids)
    except Exception:
        log.exception("could not clear memory for deleted conversation")
    return {"deleted": len(ids)}


def fingerprint(task_id: int):
    """One cheap query that changes whenever the task, its trace or its approvals change."""
    with Session() as s:
        t = s.execute(
            select(Task.status, Task.answer, Task.attempt).where(
                Task.id == task_id, Task.deleted == False
            )
        ).one_or_none()
        if not t:
            raise HTTPException(404, "Task not found")
        return (
            t.status,
            len(t.answer),
            t.attempt,
            s.scalar(select(func.max(Log.id)).where(Log.task_id == task_id)),
            s.scalar(
                select(func.count(Approval.id)).where(Approval.task_id == task_id)
            ),
            s.scalar(select(func.max(Approval.id)).where(Approval.task_id == task_id)),
            s.scalar(
                select(func.count(Approval.id)).where(
                    Approval.task_id == task_id, Approval.status == "pending"
                )
            ),
        )


@app.get("/api/tasks/{task_id}/stream", tags=["tasks"])
async def stream_task(task_id: int, user: User = Depends(current_user)):
    """Server-Sent Events: a snapshot (status, logs, partial answer) each time something changes."""
    first = await run_in_threadpool(get_task, task_id, user)  # also enforces ownership

    async def events():
        snap, last, beat = first, None, time.time()
        seen = await run_in_threadpool(fingerprint, task_id)
        while True:
            running = snap["status"] == "running"
            out = json.dumps(
                jsonable_encoder(
                    {
                        **snap,
                        "partial": shared.partial.get(task_id, "") if running else "",
                    }
                )
            )
            if out != last:
                yield f"data: {out}\n\n"
                last, beat = out, time.time()
            elif time.time() - beat > 15:
                yield ": keep-alive\n\n"
                beat = time.time()
            if not running:
                return
            await asyncio.sleep(0.3)
            try:
                fp = await run_in_threadpool(fingerprint, task_id)
                if fp != seen:
                    seen = fp
                    snap = await run_in_threadpool(get_task, task_id, user)
            except HTTPException:
                return

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


def can_review(task: Task, reviewer: User, visible: set[int]) -> bool:
    """A reviewer must not learn the contents of documents they cannot open themselves."""
    return (
        reviewer.role == "admin"
        or task.user_id == reviewer.id
        or all(c.get("doc_id") in visible for c in task.citations)
    )


@app.get("/api/approvals", tags=["approvals"])
def list_approvals(user: User = Depends(require("admin", "manager"))):
    with Session() as s:
        visible = {d.id for d in rag.visible_documents(user)}
        q = (
            select(Approval, Task, User.username)
            .join(Task, Task.id == Approval.task_id)
            .join(User, User.id == Task.user_id)
            .order_by(Approval.id.desc())
            .limit(100)
        )
        return [
            {**row(a), "requested_by": name}
            for a, t, name in s.execute(q)
            if can_review(t, user, visible)
        ]


class Decision(BaseModel):
    approve: bool
    payload: dict | None = None  # reviewer may edit an email draft before approving


@app.post("/api/approvals/{approval_id}", tags=["approvals"])
def decide(
    approval_id: int, body: Decision, user: User = Depends(require("admin", "manager"))
):
    with Session() as s:
        found = s.get(Approval, approval_id)
        if found and not can_review(
            s.get(Task, found.task_id),
            user,
            {d.id for d in rag.visible_documents(user)},
        ):
            raise HTTPException(
                403, "This action is based on documents you don't have access to"
            )
    if settings.redis_url and body.approve:
        shared.redis().set(f"hb:approval:{approval_id}", 1, ex=settings.heartbeat_ttl)
    with Session.begin() as s:
        # Atomic claim, so two reviewers (or a double click) cannot execute the same action twice.
        claimed = s.execute(
            update(Approval)
            .where(Approval.id == approval_id, Approval.status == "pending")
            .values(
                status="processing" if body.approve else "rejected",
                decided_by=user.username,
            )
        ).rowcount
        if not claimed:
            raise HTTPException(409, "Approval not found or already decided")
        a = s.get(Approval, approval_id)
        if body.approve and body.payload and a.action == "send_email":
            a.payload = {
                **a.payload,
                **{
                    k: str(v)
                    for k, v in body.payload.items()
                    if k in ("to", "subject", "body")
                },
            }
    status, result = "rejected", "Rejected by reviewer"
    if body.approve:
        try:
            with shared.heartbeat(f"hb:approval:{approval_id}"):
                status, result = "executed", tools.execute(a)
        except Exception as e:
            status, result = "failed", str(e)
    with Session.begin() as s:
        a = s.get(Approval, approval_id)
        a.status, a.result = status, result
        s.add(
            Log(
                task_id=a.task_id,
                agent="human",
                kind="decision",
                message=f"{user.username}: {status}. {result}",
            )
        )
        s.flush()
        left = s.scalar(
            select(func.count())
            .select_from(Approval)
            .where(
                Approval.task_id == a.task_id,
                Approval.status.in_(["pending", "processing"]),
            )
        )
        t = s.get(Task, a.task_id)
        if not left and t.status == "awaiting_approval":
            t.status = "completed"
    return {"status": status, "result": result}


@app.get("/api/metrics", tags=["monitoring"])
def metrics(user: User = Depends(require("admin", "manager"))):
    with Session() as s:
        total = s.scalar(select(func.count(Task.id))) or 0

        agg = s.execute(
            select(
                func.count(Task.id),
                func.coalesce(func.sum(Task.latency_ms), 0),
                func.coalesce(func.sum(Task.tokens_in + Task.tokens_out), 0),
                func.coalesce(func.sum(Task.cost_usd), 0.0),
                func.coalesce(func.sum(case((Task.status == "failed", 1), else_=0)), 0),
            ).where(Task.status != "running")
        ).one()

        done, lat, tokens, cost, failed = agg

        tool_logs = s.execute(
            select(Log.message, Log.data).where(Log.kind == "tool")
        ).all()

        # Only admins can retrieve system error details.
        if user.role == "admin":
            errors = s.execute(
                select(Log.task_id, Log.message)
                .where(Log.kind == "error")
                .order_by(Log.id.desc())
                .limit(10)
            ).all()
        else:
            errors = []

    tool_counts = {}

    for msg, data in tool_logs:
        c = tool_counts.setdefault(msg, {"calls": 0, "failed": 0})
        c["calls"] += 1
        c["failed"] += not data.get("ok")

    n = done or 1

    return {
        "tasks": total,
        "success_rate": (done - failed) / n if done else None,
        "failed": int(failed),
        "avg_latency_ms": int(lat / n),
        "tokens": int(tokens),
        "cost_usd": round(float(cost), 4),
        "tools": tool_counts,
        "recent_errors": [
            {"task_id": task_id, "message": message}
            for task_id, message in reversed(errors)
        ],
        "errors_visible": user.role == "admin",
    }


dist = ROOT / "frontend" / "dist"
if dist.exists():
    app.mount("/assets", StaticFiles(directory=dist / "assets"))

    @app.middleware("http")
    async def cache_assets(request: Request, call_next):
        r = await call_next(request)
        if request.url.path.startswith("/assets/"):
            r.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return r

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404)
        return FileResponse(dist / "index.html")
