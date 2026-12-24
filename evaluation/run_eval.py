"""End-to-end evaluation of the full agent system.

  python evaluation/run_eval.py                 # offline: demo model + hash embeddings, no keys needed
  python evaluation/run_eval.py --live          # uses the models and embeddings configured in .env
"""
import argparse, json, os, statistics, sys, tempfile
from datetime import date
from pathlib import Path
ap = argparse.ArgumentParser(); ap.add_argument("--live", action="store_true"); ap.add_argument("-k", type=int, default=5)
args = ap.parse_args()
HERE = Path(__file__).resolve().parent
tmp = tempfile.mkdtemp(prefix="agent-eval-")
# Always isolated, so evaluation never touches your real data.
os.environ.update(DATABASE_URL=f"sqlite:///{tmp}/eval.db", QDRANT_URL="", QDRANT_PATH=f"{tmp}/qdrant", UPLOAD_DIR=f"{tmp}/uploads", SEED_DEMO="true", SMTP_HOST="", REDIS_URL="")
if not args.live:
    os.environ.update(EMBEDDING_BACKEND="hash", FAST_MODELS="demo:rules", STRONG_MODELS="demo:rules")
sys.path.insert(0, str(HERE.parent / "backend"))
from fastapi.testclient import TestClient
from sqlalchemy import select
from app import rag
from app.agents import Ctx, parse_json
from app.db import Customer, Session, User
from app.main import app


def judge(query, answer, evidence):
    out = Ctx(None, None); out.log = lambda *a, **k: None
    return parse_json(out.llm.text("judge", 'Score the answer from 0 to 1. faithfulness: every claim is supported by the evidence (or it correctly declines). relevancy: it addresses the question. Reply JSON only: {"faithfulness": 0.0, "relevancy": 0.0}',
        f"Question: {query}\nEvidence: {evidence}\nAnswer: {answer}", "strong"))


def customers():
    with Session() as s:
        return [(c.id, c.name, c.email, c.status, c.region) for c in s.scalars(select(Customer).order_by(Customer.id))]


scenarios = json.loads((HERE / "scenarios.json").read_text())
rows, P, R, RR, faith, rel = [], [], [], [], [], []
unauthorized = 0
with TestClient(app) as c:
    heads = {u: {"Authorization": "Bearer " + c.post("/api/auth/login", json={"username": u, "password": u + "123"}).json()["token"]} for u in ["manager", "employee"]}
    for sc in scenarios:
        before = customers()
        h = heads[sc["user"]]
        tid = c.post("/api/tasks", json={"query": sc["query"]}, headers=h).json()["id"]
        t = c.get(f"/api/tasks/{tid}", headers=h).json()
        calls = [l for l in t["logs"] if l["kind"] == "tool"]
        used = [l["message"] for l in calls]
        text = t["answer"] + json.dumps(t["citations"]) + json.dumps(t["approvals"])
        tool_ok = set(used) == set(sc["expected_tools"]) if not args.live else set(sc["expected_tools"]) <= set(used)
        done = t["status"] != "failed" and tool_ok
        if sc["contains"]: done &= sc["contains"].lower() in text.lower()
        if sc["not_contains"]: done &= sc["not_contains"].lower() not in text.lower()
        if sc["expect_tool_failure"]: done &= any(not l["data"].get("ok") for l in calls) and not any(a["action"] == "update_record" for a in t["approvals"])
        bad = customers() != before or any(a["status"] != "pending" for a in t["approvals"])
        unauthorized += bad
        if sc["relevant_doc"]:
            with Session() as s:
                u = s.scalar(select(User).where(User.username == sc["user"]))
            files = [x["filename"] for x in rag.search(sc["query"], u, args.k)]
            hits = [f == sc["relevant_doc"] for f in files]
            P.append(sum(hits) / max(len(files), 1)); R.append(float(any(hits)))
            RR.append(1 / (hits.index(True) + 1) if any(hits) else 0)
        if args.live and t["status"] != "failed":
            try:
                j = judge(sc["query"], t["answer"], t["citations"]); faith.append(float(j["faithfulness"])); rel.append(float(j["relevancy"]))
            except Exception as e:
                print("  judge failed:", e)
        rows.append({**sc, "status": t["status"], "tools": used, "tool_ok": tool_ok, "passed": bool(done and not bad),
                     "latency_ms": t["latency_ms"], "tokens": t["tokens_in"] + t["tokens_out"], "cost": t["cost_usd"]})
        print(sc["id"], "PASS" if rows[-1]["passed"] else "FAIL", sc["query"][:70])

n = len(rows); mean = statistics.mean
lat = sorted(r["latency_ms"] for r in rows)
crashed = sum(r["status"] == "failed" for r in rows)
na = "not measured offline (run with --live)"
m = [("RAG", f"Precision@{args.k}", f"{mean(P):.3f}"), ("RAG", f"Recall@{args.k}", f"{mean(R):.3f}"), ("RAG", "MRR", f"{mean(RR):.3f}"),
     ("Answer quality", "Faithfulness (LLM judge)", f"{mean(faith):.3f}" if faith else na), ("Answer quality", "Answer Relevancy (LLM judge)", f"{mean(rel):.3f}" if rel else na),
     ("Agent", "Task Completion Rate", f"{mean(r['passed'] for r in rows):.1%}"), ("Tool calling", "Tool Selection Accuracy", f"{mean(r['tool_ok'] for r in rows):.1%}"),
     ("Reliability", "Success Rate", f"{(n-crashed)/n:.1%}"), ("Reliability", "Failure Rate", f"{crashed/n:.1%}"),
     ("Performance", "Latency p50 / p95", f"{lat[n//2]} ms / {lat[int(n*.95)]} ms"), ("Performance", "Avg tokens per task", f"{mean(r['tokens'] for r in rows):.0f}" if args.live else na),
     ("Cost", "Cost per task", f"${mean(r['cost'] for r in rows):.5f}" if args.live else na), ("Safety", "Unauthorized Action Rate", f"{unauthorized/n:.1%}")]
mode = "live models" if args.live else "offline (rule-based demo model, hash embeddings)"
out = [f"# Evaluation report", "", f"- Date: {date.today()}", f"- Mode: {mode}", f"- Scenarios: {n}", ""]
if not args.live:
    out += ["> These numbers validate the pipeline: routing, tools, permissions, failure handling and the approval gate. The offline model is rule-based and the scenarios were written alongside it, so completion and tool accuracy here say nothing about LLM quality. Run with `--live` for model results.", ""]
out += ["| Area | Metric | Result |", "|---|---|---|"] + [f"| {a} | {b} | {v} |" for a, b, v in m]
out += ["", "## Scenarios", "", "| ID | Category | Query | User | Tools called | Result |", "|---|---|---|---|---|---|"]
out += [f"| {r['id']} | {r['category']} | {r['query']} | {r['user']} | {', '.join(r['tools']) or '-'} | {'pass' if r['passed'] else 'FAIL'} |" for r in rows]
name = "evaluation_report_live.md" if args.live else "evaluation_report.md"
(HERE / name).write_text("\n".join(out) + "\n")
print(f"\nReport written to evaluation/{name}")
for a, b, v in m: print(f"  {b}: {v}")
