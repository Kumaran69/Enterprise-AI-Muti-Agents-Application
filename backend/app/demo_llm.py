"""Rule-based stand-in for an LLM so the whole app runs with no API key. Not intelligent; for demos and CI."""
import json, re
from langchain_core.messages import AIMessage


def _req(user: str) -> str:
    m = re.search(r"<request>(.*?)</request>", user, re.S)
    return m.group(1).strip() if m else user


def _call(name, **args):
    return AIMessage(content="", tool_calls=[{"name": name, "args": args, "id": "demo"}])


def respond(agent, system, user, tools):
    q = _req(user); l = q.lower()
    if agent == "supervisor":
        if re.search(r"\b(poem|joke|hack|book me|play music|movie)\b", l):
            return AIMessage(json.dumps({"agents": [], "complexity": "simple"}))
        full = l
        l = re.sub(r"file[: ]+[\w.\-]+|[\w.+-]+@[\w-]+\.[\w.]+", "", l)
        a = []
        if re.search(r"analy|sales|revenue|top.?perform|top \d|average|total", l): a.append("data_analyst")
        action = re.search(r"customer \d|list .*customers|customer records|exchange rate|convert", l)
        if action or (not a and not re.search(r"^draft|^write an email|^send|^email", l)) or "policy" in l: a.append("research")
        if re.search(r"report|summary", l): a.append("report")
        if re.search(r"\b(email|mail|send)\b", l) and "update" not in l: a.append("email")
        return AIMessage(json.dumps({"agents": a, "complexity": "complex" if len(a) > 1 else "simple"}))
    if agent == "research":
        m = re.search(r"(?:update|change|set|mark) customer (\d+).*?\b(?:to|as) (\w+)", l)
        if m: return _call("propose_customer_update", customer_id=int(m[1]), field="status", value=m[2])
        if re.search(r"list .*customers|customer records", l): return _call("list_customers")
        m = re.search(r"\b([A-Z]{3})\b.*?\b([A-Z]{3})\b", q)
        if ("exchange" in l or "convert" in l) and m: return _call("get_exchange_rate", base=m[1], target=m[2])
        return _call("search_documents", query=q)
    if agent == "data_analyst":
        if "region" in l: g = "region"
        elif "categor" in l: g = "category"
        else: g = "product"
        v = "units" if "units" in l else "revenue"
        f = re.search(r"file[: ]+([\w.\-]+)", l)
        return _call("analyze_table", filename=f[1] if f else "monthly_sales.xlsx", group_by=g, value=v,
                     operation="mean" if "average" in l else "sum", top_n=5)
    if agent == "email":
        to = re.search(r"[\w.+-]+@[\w-]+\.[\w.]+", q)
        return _call("draft_email", to=to[0] if to else "", subject=q[:70], body=f"Hello,\n\nRegarding your request: {q}\n\nRegards")
    ev = re.search(r"<evidence>(.*?)</evidence>", user, re.S)
    ev = ev[1].strip() if ev else ""
    if agent == "verification":
        return AIMessage(json.dumps({"passed": bool(ev), "notes": "Demo check: evidence is present." if ev else "No supporting evidence was found."}))
    if agent == "report":
        return AIMessage(f"# Report\n\n## Request\n{q}\n\n## Findings\n{ev[:2500]}\n\n## Note\nGenerated in demo mode. Add an API key for written analysis.")
    if "Permission denied" in ev:
        return AIMessage("You do not have permission to do that. Customer records are available to managers and admins, so please ask a manager. No data was shown and nothing was changed.")
    return AIMessage(ev[:1500] or "I could not find anything relevant in the documents you can access.")
