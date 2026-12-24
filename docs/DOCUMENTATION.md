# Project documentation

## How a request flows
1. `POST /api/tasks` stores the task and starts `agents.run_task` in the background.
2. Recent turns of the conversation and similar past requests by the same user (Qdrant `memory`) are loaded as context.
3. **Supervisor** returns a plan (which agents) and a complexity, which selects the fast or strong model chain.
4. **Data Analyst / Research** choose tools through native LLM tool calling and collect evidence.
5. **Verification** checks whether the evidence is sufficient and relevant.
6. **Report** or **Email** produce the output. Side effects are stored as `pending` approvals.
7. A manager or admin approves; only then does `tools.execute` run.

## Code map
| File | Responsibility |
|---|---|
| `backend/app/main.py` | REST API |
| `backend/app/agents.py` | LangGraph graph and the six agents |
| `backend/app/tools.py` | Agent tools and approved-action executor |
| `backend/app/rag.py` | Extraction, chunking, embeddings, Qdrant search, memory |
| `backend/app/llm.py` | Model routing, retries, fallback |
| `backend/app/demo_llm.py` | Rule-based model used when no key is configured |
| `backend/app/auth.py` | Passwords, JWT, role checks |
| `backend/app/db.py` | SQLAlchemy models |
| `frontend/src/pages/` | Chat, Documents, Approvals, Monitoring |
| `evaluation/` | 45 scenarios, runner, report |

## Where each requirement lives
| Requirement | Implementation |
|---|---|
| PDF/DOCX/CSV/XLSX upload | `rag.extract` |
| Chunking + embeddings | `RecursiveCharacterTextSplitter` + BGE-small via FastEmbed |
| Citations | `tools.search_documents` → `Task.citations` |
| Multi-agent + planning | `agents.build_graph` |
| External API tool | `tools.get_exchange_rate` (Frankfurter, no key) |
| Memory | `agents.history_for`, `rag.recall` |
| Human approval | `Approval` table + `main.decide` |
| Retries, fallback, routing | `llm.Router` |
| Observability | `Log` table, trace UI, Monitoring page, LangSmith via env |
| Security | JWT, 3 roles, per-document visibility applied as a Qdrant filter |

## Design decisions
- **The model cannot perform side effects.** Its tools can only create a pending approval, so a prompt injection in a document cannot send an email or change a record by itself.
- **Permissions are applied before retrieval.** Restricted chunks never reach the prompt.
- **Data analysis uses a constrained tool** (group + aggregate), not model-generated Python, so no arbitrary code is executed.
- **Permissions are re-checked on memory.** Long-term memory stores requests only, and a past answer is withheld from conversation history if the user has lost access to any document it cited.
- **Reviewers are permission-checked too.** A manager cannot see or approve an action built on a document they cannot open.
- **Real-time updates use Server-Sent Events**: the traffic is one-way (server to browser), so SSE is simpler than WebSockets.

## Known limitations / future work
- No OCR for scanned PDFs.
- Analyst reads the first sheet of a workbook and supports group-by aggregations only.
- Two modes: a single process with no extra services, or multiple app servers and Celery workers with Redis. See [SCALING.md](SCALING.md).
- Schema changes go through Alembic (`backend/migrations`); migrations run automatically at startup.
