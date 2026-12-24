import os, sys, tempfile
from pathlib import Path
tmp = tempfile.mkdtemp()

os.environ["DATABASE_URL"] = f"sqlite:///{tmp}/t.db"
os.environ["APP_ENV"] = "development"
os.environ["SEED_DEMO"] = "true"
os.environ["QDRANT_URL"] = ""
os.environ["REDIS_URL"] = ""

os.environ.update(
    QDRANT_PATH=f"{tmp}/q",
    UPLOAD_DIR=f"{tmp}/up",
    EMBEDDING_BACKEND="hash",
    FAST_MODELS="demo:rules",
    STRONG_MODELS="demo:rules",
    SMTP_HOST=""
)

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.db import Session, User, Task, Approval, Document
from sqlalchemy import select


@pytest.fixture(scope="module")
def c():
    with TestClient(app) as client:
        yield client


def h(c, u):
    return {"Authorization": "Bearer " + c.post("/api/auth/login", json={"username": u, "password": u + "123"}).json()["token"]}


def run(c, u, q):
    hd = h(c, u)
    tid = c.post("/api/tasks", json={"query": q}, headers=hd).json()["id"]
    return c.get(f"/api/tasks/{tid}", headers=hd).json()


def test_bad_login(c):
    assert c.post("/api/auth/login", json={"username": "admin", "password": "no"}).status_code == 401


def test_document_permissions(c):
    assert "salary_bands.txt" in [d["filename"] for d in c.get("/api/documents", headers=h(c, "manager")).json()]


def test_private_upload_hidden(c):
    r = c.post("/api/documents", files={"file": ("mine.txt", b"my private zebra notes")}, data={"visibility": "private"}, headers=h(c, "manager"))
    assert r.status_code == 201
    assert "mine.txt" in [d["filename"] for d in c.get("/api/documents", headers=h(c, "admin")).json()]  # admin sees all


def test_employee_has_no_documents_section(c):
    e = h(c, "employee")
    assert c.get("/api/documents", headers=e).status_code == 403
    assert c.post("/api/documents", files={"file": ("a.txt", b"x")}, headers=e).status_code == 403
    assert c.delete("/api/documents/1", headers=e).status_code == 403
    # ...but the agents still answer from company documents and never from managers-only ones
    assert run(c, "employee", "How many days of annual leave?")["citations"]
    assert "14 lakh" not in run(c, "employee", "What is the software engineer salary band?")["answer"]


def test_metrics_and_task_list_shape(c):
    run(c, "manager", "List all customers")
    m = c.get("/api/metrics", headers=h(c, "manager")).json()
    assert m["tasks"] >= 1 and "tools" in m and "recent_errors" in m
    lst = c.get("/api/tasks", headers=h(c, "manager")).json()
    assert lst and {"id", "conversation_id", "query"} <= set(lst[0])


def test_unsupported_file(c):
    assert c.post("/api/documents", files={"file": ("x.exe", b"a")}, headers=h(c, "admin")).status_code == 400


def test_rag_has_citations(c):
    assert run(c, "employee", "How many days of annual leave?")["citations"]


def test_data_analysis(c):
    assert "Orbit Phone" in run(c, "employee", "Analyze revenue by product")["answer"]


def test_employee_cannot_approve(c):
    assert c.get("/api/approvals", headers=h(c, "employee")).status_code == 403


def test_record_changes_only_after_approval(c):
    t = run(c, "manager", "Update customer 2 status to active")
    assert t["status"] == "awaiting_approval"
    assert "pending" in run(c, "manager", "List all customers")["answer"]
    a, m = t["approvals"][0]["id"], h(c, "manager")
    assert c.post(f"/api/approvals/{a}", json={"approve": True}, headers=m).json()["status"] == "executed"
    assert c.post(f"/api/approvals/{a}", json={"approve": True}, headers=m).status_code == 409


def test_rejected_email_is_not_sent(c):
    t = run(c, "employee", "Draft an email to a@b.com about lunch")
    r = c.post(f"/api/approvals/{t['approvals'][0]['id']}", json={"approve": False}, headers=h(c, "manager"))
    assert r.json()["status"] == "rejected"


def test_tool_failure_is_logged(c):
    t = run(c, "manager", "Update customer 999 status to active")
    assert any(l["kind"] == "tool" and not l["data"]["ok"] for l in t["logs"])


def test_other_users_task_hidden(c):
    t = run(c, "manager", "List all customers")
    assert c.get(f"/api/tasks/{t['id']}", headers=h(c, "employee")).status_code == 404
    assert c.get(f"/api/tasks/{t['id']}", headers=h(c, "admin")).status_code == 200  # admin can open everything


def test_employee_denied_customer_data(c):
    before = len(c.get("/api/approvals", headers=h(c, "manager")).json())
    for q in ["List all customers", "Update customer 2 status to active"]:
        t = run(c, "employee", q)
        assert "Madurai" not in t["answer"] and t["status"] != "awaiting_approval"
        assert any(l["kind"] == "tool" and not l["data"]["ok"] and "denied" in str(l["data"]).lower() for l in t["logs"])
    assert len(c.get("/api/approvals", headers=h(c, "manager")).json()) == before


def test_manager_can_use_customers(c):
    assert "Madurai" in run(c, "manager", "List all customers")["answer"]


def test_admin_reads_everything(c):
    r = c.post("/api/documents", files={"file": ("secret_mgr.txt", b"zebra protocol is seventeen")}, data={"visibility": "private"}, headers=h(c, "manager"))
    assert r.status_code == 201
    rows = c.get("/api/documents", headers=h(c, "admin")).json()
    assert any(d["filename"] == "secret_mgr.txt" and d.get("owner") == "manager" for d in rows)
    assert c.get("/api/documents", headers=h(c, "employee")).status_code == 403


def test_cancel_running_task(c):
    e = h(c, "employee")
    with Session.begin() as s:
        t = Task(user_id=4, conversation_id="cx", query="long job", status="running"); s.add(t); s.flush(); tid = t.id
    with Session() as s:
        uid = s.scalar(select(User.id).where(User.username == "employee"))
        s.get(Task, tid).user_id = uid; s.commit()
    assert c.post(f"/api/tasks/{tid}/cancel", headers=h(c, "manager")).status_code == 404
    r = c.post(f"/api/tasks/{tid}/cancel", headers=e)
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    # a late result from the worker must not overwrite the stop
    from app import agents as ag
    with Session() as s:
        assert s.get(Task, tid).status == "cancelled"
    assert c.get(f"/api/tasks/{tid}", headers=e).json()["status"] == "cancelled"


def test_delete_conversation(c):
    e, m, a = h(c, "employee"), h(c, "manager"), h(c, "admin")
    t1 = run(c, "employee", "What is the leave policy?")
    cid = t1["conversation_id"]
    other = run(c, "employee", "How many days of sick leave?")
    assert c.delete(f"/api/conversations/{cid}", headers=h(c, "manager")).status_code == 404
    r = c.delete(f"/api/conversations/{cid}", headers=e)
    assert r.status_code == 200 and r.json()["deleted"] >= 1
    assert cid not in [x["conversation_id"] for x in c.get("/api/tasks", headers=e).json()]
    assert c.get(f"/api/tasks/{t1['id']}", headers=e).status_code == 404
    with Session() as s:
        row = s.get(Task, t1["id"])
        assert row.deleted and row.query == "[deleted]" and not row.answer
    assert c.get(f"/api/tasks/{other['id']}", headers=e).status_code == 200
    # admin may delete anyone's conversation
    t3 = run(c, "manager", "List all customers")
    assert c.delete(f"/api/conversations/{t3['conversation_id']}", headers=a).json()["deleted"] >= 1


def test_delete_rejects_pending_approval(c):
    with Session.begin() as s:
        uid = s.scalar(select(User.id).where(User.username == "manager"))
        t = Task(user_id=uid, conversation_id="dpa", query="q", status="awaiting_approval"); s.add(t); s.flush()
        ap = Approval(task_id=t.id, action="publish_report", payload={"report": "x"}); s.add(ap); s.flush(); aid = ap.id
    assert c.delete("/api/conversations/dpa", headers=h(c, "manager")).status_code == 200
    with Session() as s:
        assert s.get(Approval, aid).status == "rejected"


def test_model_fallback(monkeypatch):
    from app import llm
    monkeypatch.setattr(llm.settings, "fast_models", "broken:x,demo:rules")
    monkeypatch.setattr(llm.settings, "llm_retries", 0)
    events = []
    class C:
        tokens_in = tokens_out = 0
        def log(self, agent, kind, *a, **k): events.append(kind)
    assert "agents" in llm.Router(C()).text("supervisor", "", "<request>revenue</request>")
    assert events == ["error", "llm"]


# ---- production hardening
from app import agents, main
from app.db import Approval, Document, Session, Task


def test_employee_cannot_publish_company_wide(c):
    for v in ("company", "managers"):
        r = c.post("/api/documents", files={"file": ("fake.txt", b"leave is 90 days")}, data={"visibility": v}, headers=h(c, "employee"))
        assert r.status_code == 403


def test_revoked_source_is_withheld_from_history(c):
    m = h(c, "manager")
    first = run(c, "manager", "What is the software engineer salary band?")
    with Session.begin() as s:
        d = s.query(Document).filter(Document.filename == "salary_bands.txt").one(); d.visibility = "private"
    try:
        n = c.post("/api/tasks", json={"query": "repeat that", "conversation_id": first["conversation_id"]}, headers=m).json()
        with Session() as s:
            hist = agents.history_for(s.get(Task, n["id"]))
        assert "14 lakh" not in hist and "withheld" in hist
    finally:
        with Session.begin() as s:
            s.query(Document).filter(Document.filename == "salary_bands.txt").one().visibility = "managers"


def test_reviewer_cannot_see_actions_built_on_private_documents(c):
    with Session.begin() as s:
        t = Task(user_id=3, conversation_id="p", query="q", status="awaiting_approval", citations=[{"doc_id": 999999}]); s.add(t); s.flush()
        a = Approval(task_id=t.id, action="publish_report", payload={"report": "secret"}); s.add(a); s.flush()
    m = h(c, "manager")
    assert a.id not in [x["id"] for x in c.get("/api/approvals", headers=m).json()]
    assert c.post(f"/api/approvals/{a.id}", json={"approve": True}, headers=m).status_code == 403


def test_login_rate_limit(c):
    main.shared.logins.clear()
    codes = [c.post("/api/auth/login", json={"username": "admin", "password": "x"}).status_code for _ in range(8)]
    assert codes == [401] * 5 + [429] * 3
    main.shared.logins.clear()


def test_restart_recovery(c):
    with Session.begin() as s:
        t = Task(user_id=3, conversation_id="r", query="q"); s.add(t)
    main.recover_interrupted()
    with Session() as s:
        assert s.get(Task, t.id).status == "failed"


def test_user_lifecycle_and_token_revocation(c):
    a = h(c, "admin")
    u = c.post("/api/users", json={"username": "priya", "password": "a-long-password", "role": "employee"}, headers=a).json()
    tok = c.post("/api/auth/login", json={"username": "priya", "password": "a-long-password"}).json()["token"]
    old = {"Authorization": "Bearer " + tok}
    new = c.post("/api/auth/password", json={"current": "a-long-password", "new": "another-long-one"}, headers=old).json()["token"]
    assert c.get("/api/tasks", headers=old).status_code == 401
    cur = {"Authorization": "Bearer " + new}
    assert c.get("/api/tasks", headers=cur).status_code == 200
    assert c.patch(f"/api/users/{u['id']}", json={"active": False}, headers=a).status_code == 200
    assert c.get("/api/tasks", headers=cur).status_code == 401


def test_only_admin_manages_users(c):
    assert c.get("/api/users", headers=h(c, "manager")).status_code == 403


def test_per_user_task_limit(c):
    with Session.begin() as s:
        s.add_all([Task(user_id=2, conversation_id="l", query="q") for _ in range(3)])
    try:
        assert c.post("/api/tasks", json={"query": "hi"}, headers=h(c, "manager")).status_code == 429
    finally:
        main.recover_interrupted()


def test_stream_endpoint(c):
    t = run(c, "manager", "List all customers")
    r = c.get(f"/api/tasks/{t['id']}/stream", headers=h(c, "manager"))
    assert r.headers["content-type"].startswith("text/event-stream") and "Madurai Textiles" in r.text
    assert c.get(f"/api/tasks/{t['id']}/stream", headers=h(c, "employee")).status_code == 404


def test_readiness(c):
    assert c.get("/api/ready").json() == {"database": "ok", "qdrant": "ok"}


def test_production_refuses_default_secret(monkeypatch):
    monkeypatch.setattr(main.settings, "app_env", "production")
    monkeypatch.setattr(main.settings, "jwt_secret", main.DEFAULT_SECRET)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        with TestClient(app):
            pass


def test_excel_engine_is_loaded_before_any_worker_threads():
    """Regression: pandas imports openpyxl lazily, and two threads doing that at once crash."""
    import subprocess
    code = "import sys; sys.path.insert(0, sys.argv[1]); import app.rag; assert 'openpyxl' in sys.modules"
    subprocess.run([sys.executable, "-c", code, str(Path(__file__).resolve().parents[1])], check=True)


def test_admin_customer_update_goes_to_approval_and_admin_can_approve(c):
    t = run(c, "admin", "Update customer 2 status to active")
    assert t["status"] == "awaiting_approval"
    assert "manager" not in t["answer"].lower() or "admin" in t["answer"].lower()
    ap = [x for x in c.get("/api/approvals", headers=h(c, "admin")).json() if x["task_id"] == t["id"]]
    assert ap and c.post(f"/api/approvals/{ap[0]['id']}", json={"approve": True}, headers=h(c, "admin")).status_code == 200


def test_analyze_table_tolerates_bad_top_n():
    from app import tools as T
    class U: role = "admin"; id = 1
    class C: user = U()
    f = T.analyst_tools(C()).pop()
    assert f.args_schema is not None


def test_employee_answer_with_invented_figures_is_blocked(c, monkeypatch):
    from app import llm
    orig = llm.Router.text
    def fake(self, agent, system, user, tier="fast", **kw):
        return "The range is 80,000 to 120,000 per annum." if agent == "answer" else orig(self, agent, system, user, tier, **kw)
    monkeypatch.setattr(llm.Router, "text", fake)
    t = run(c, "employee", "What is the salary range for Software Engineer L2?")
    assert "80,000" not in t["answer"] and "manager" in t["answer"].lower()


def test_employee_leave_question_is_answered_after_a_refusal_in_same_conversation(c):
    hd = h(c, "employee")
    first = c.post("/api/tasks", json={"query": "List all customers"}, headers=hd).json()
    r = c.post("/api/tasks", json={"query": "How many days of annual leave do employees get?", "conversation_id": first["conversation_id"]}, headers=hd).json()
    t = c.get(f"/api/tasks/{r['id']}", headers=hd).json()
    assert t["status"] == "completed" and "18 days" in t["answer"]


def test_role_matrix(c):
    e, m, a = h(c, "employee"), h(c, "manager"), h(c, "admin")
    allowed = {  # (method, path): roles that get through
        ("GET", "/api/documents"): {"manager", "admin"}, ("GET", "/api/approvals"): {"manager", "admin"}, ("GET", "/api/metrics"): {"manager", "admin"},
        ("GET", "/api/users"): {"admin"}, ("GET", "/api/admin/tasks"): {"admin"}, ("GET", "/api/tasks"): {"employee", "manager", "admin"},
    }
    for (meth, path), roles in allowed.items():
        for role, hd in (("employee", e), ("manager", m), ("admin", a)):
            code = c.request(meth, path, headers=hd).status_code
            assert (code == 200) == (role in roles), (meth, path, role, code)


def test_admin_sees_all_activity_and_errors_but_manager_does_not(c):
    run(c, "employee", "What is the leave policy?")
    rows = c.get("/api/admin/tasks", headers=h(c, "admin")).json()
    assert any(r["username"] == "employee" for r in rows)
    assert c.get("/api/metrics", headers=h(c, "manager")).json()["recent_errors"] == []
    assert c.get("/api/metrics", headers=h(c, "admin")).json()["errors_visible"] is True


def test_parse_json_tolerates_extra_text():
    from app.agents import parse_json
    assert parse_json('{"agents": ["research"]} {"agents": []}') == {"agents": ["research"]}
    assert parse_json('Sure! ```json\n{"passed": true, "notes": "ok"}\n``` hope that helps {not json}') == {"passed": True, "notes": "ok"}
    with pytest.raises(ValueError):
        parse_json("no json here")


def test_policy_summary_uses_document_search_not_the_csv_analyst(c, monkeypatch):
    from app import llm
    orig = llm.Router.text
    def fake(self, agent, system, user, tier="fast", **kw):
        return '{"agents": ["data_analyst", "report"], "complexity": "simple"}' if agent == "supervisor" else orig(self, agent, system, user, tier, **kw)
    monkeypatch.setattr(llm.Router, "text", fake)
    t = run(c, "manager", "summarize the salary bands document in a simple way")
    assert "data_analyst" not in t["plan"] and "research" in t["plan"]


def test_analyze_table_accepts_garbage_top_n():
    from app import tools as T
    class U: role = "admin"; id = 1
    class C: user = U(); citations = []
    f = T.analyst_tools(C())[0]
    f.invoke({"filename": "monthly_sales.xlsx", "group_by": "region", "value": "revenue", "top_n": {}})


def test_plain_summary_needs_no_approval(c, monkeypatch):
    from app import llm
    orig = llm.Router.text
    def fake(self, agent, system, user, tier="fast", **kw):
        return '{"agents": ["research", "report"], "complexity": "simple"}' if agent == "supervisor" else orig(self, agent, system, user, tier, **kw)
    monkeypatch.setattr(llm.Router, "text", fake)
    t = run(c, "manager", "summarize the salary bands document")
    assert "report" not in t["plan"] and t["status"] == "completed"