"""Tools the agents can call. Read-only tools run at once; side effects only create Approval rows."""
import smtplib
from email.message import EmailMessage
from typing import Literal, Any
import httpx, pandas as pd
from langchain_core.tools import tool
from sqlalchemy import select
from . import rag
from .config import settings
from .db import Approval, Customer, Session


def _customer_access(ctx):
    if ctx.user.role not in ("manager", "admin"):
        raise PermissionError(f"Permission denied: your role ({ctx.user.role}) cannot access customer records. Ask a manager.")


def research_tools(ctx):
    @tool
    def search_documents(query: str) -> str:
        """Search the company documents the user is allowed to read."""
        hits = rag.search(query, ctx.user)
        out = []
        for h in hits:
            ctx.citations.append({"n": len(ctx.citations) + 1, "doc_id": h["doc_id"], "filename": h["filename"], "location": h["location"],
                                  "score": h["score"], "snippet": h["text"][:400]})
            out.append(f"[{len(ctx.citations)}] ({h['filename']}, {h['location']})\n{h['text']}")
        return "\n\n".join(out)

    @tool
    def list_customers() -> str:
        """Read the customers table from the company database. Managers and admins only."""
        _customer_access(ctx)
        with Session() as s:
            return "\n".join(f"#{c.id} {c.name} | {c.email} | {c.status} | {c.region}" for c in s.scalars(select(Customer).order_by(Customer.id)))

    @tool
    def propose_customer_update(customer_id: int, field: Literal["name", "email", "status", "region"], value: str) -> str:
        """Propose a change to a customer record. Managers and admins only; applied only after approval."""
        _customer_access(ctx)
        with Session() as s:
            c = s.get(Customer, customer_id)
            if not c:
                raise ValueError(f"Customer {customer_id} does not exist")
            ctx.propose("update_record", {"customer_id": customer_id, "field": field, "old": getattr(c, field), "value": value})
        return (f"Change to customer {customer_id} ({field} -> {value}) is queued and nothing has been modified yet. "
                f"The user is a {ctx.user.role}: tell them to open the Approvals page in the sidebar and approve or reject it themselves; they do not need anyone else.")

    @tool
    def get_exchange_rate(base: str, target: str) -> str:
        """Get the latest exchange rate between two ISO currency codes from the Frankfurter API."""
        r = httpx.get("https://api.frankfurter.dev/v1/latest", params={"base": base.upper(), "symbols": target.upper()}, timeout=10, follow_redirects=True)
        r.raise_for_status()
        d = r.json()
        return f"1 {base.upper()} = {d['rates'][target.upper()]} {target.upper()} (as of {d['date']}, frankfurter.dev)"

    return [search_documents, list_customers, propose_customer_update, get_exchange_rate]


def analyst_tools(ctx):
    @tool
    def analyze_table(filename: str, group_by: str, value: str, operation: Literal["sum", "mean", "count", "min", "max"] = "sum", top_n: Any = 10) -> str:
        """Group a CSV/XLSX file by a column and aggregate a numeric column. Returns the top rows."""
        try: top_n = max(1, int(top_n))
        except (TypeError, ValueError): top_n = 10
        doc = next((d for d in rag.visible_documents(ctx.user) if d.filename.lower() == filename.lower()), None)
        if not doc:
            raise ValueError(f"File '{filename}' does not exist or you do not have access to it")
        df = pd.read_csv(doc.path) if doc.path.lower().endswith(".csv") else pd.read_excel(doc.path)
        cols = {str(c).lower(): c for c in df.columns}
        try:
            g, v = cols[group_by.lower()], cols[value.lower()]
        except KeyError:
            raise ValueError(f"Unknown column. Available: {list(df.columns)}")
        res = df.groupby(g)[v].agg(operation).sort_values(ascending=False).head(top_n)
        ctx.citations.append({"n": len(ctx.citations) + 1, "doc_id": doc.id, "filename": doc.filename, "location": f"{operation} of {v} by {g}", "score": 1, "snippet": res.to_string()})
        return f"[{len(ctx.citations)}] {operation} of {v} by {g} from {doc.filename} ({len(df)} rows):\n{res.round(2).to_string()}"

    return [analyze_table]


def email_tools(ctx):
    @tool
    def draft_email(to: str, subject: str, body: str) -> str:
        """Draft an email. It is sent only after a manager approves it."""
        ctx.propose("send_email", {"to": to, "subject": subject, "body": body})
        return f"Email draft to '{to or '(recipient needed)'}' with subject '{subject}' is waiting for approval. It has NOT been sent.\n\n{body}"

    return [draft_email]


def execute(approval: Approval) -> str:
    """Perform an approved action. Called only from the approval endpoint."""
    p = approval.payload
    if approval.action == "update_record":
        if p["field"] not in {"name", "email", "status", "region"}:
            raise ValueError("Field is not editable")
        with Session.begin() as s:
            c = s.get(Customer, p["customer_id"])
            if not c:
                raise ValueError("Customer no longer exists")
            if getattr(c, p["field"]) != p["old"]:
                raise ValueError("Record changed since this was proposed; create a new request")
            setattr(c, p["field"], p["value"])
        return f"Customer {p['customer_id']}: {p['field']} changed from {p['old']} to {p['value']}"
    if approval.action == "send_email":
        if "@" not in p.get("to", ""):
            raise ValueError("A valid recipient address is required")
        if not settings.smtp_host:
            return f"SIMULATED: no SMTP server configured. Email to {p['to']} recorded in outbox, not delivered."
        m = EmailMessage()
        m["From"], m["To"], m["Subject"] = settings.smtp_from or settings.smtp_user, p["to"], p["subject"]
        m.set_content(p["body"])
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as srv:
            srv.starttls()
            if settings.smtp_user:
                srv.login(settings.smtp_user, settings.smtp_password)
            srv.send_message(m)
        return f"Email sent to {p['to']}"
    if approval.action == "publish_report":
        return "Report approved"
    raise ValueError(f"Unknown action {approval.action}")