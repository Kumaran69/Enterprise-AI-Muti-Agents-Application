# Intelligent Enterprise AI Agent (v3)

Multi-agent automation platform with RAG, tool calling, human approval, live streaming and an optional Redis + Celery task queue for scaling.

**Stack:** Python · FastAPI · LangGraph · LangChain · Qdrant · BGE-small embeddings · PostgreSQL / SQLite · Redis · Celery · React · TypeScript · Tailwind CSS

![Chat with live agent trace](docs/screenshots/realtime.png)

## Features
- Six agents on LangGraph: Supervisor, Research, Data Analyst, Report, Email, Verification
- Upload PDF, DOCX, CSV, XLSX, TXT, MD and ask questions with source citations
- Excel/CSV analysis and automated reports
- Emails, record changes and reports wait for manager/admin approval
- Gemini, OpenAI or Ollama, with complexity-based routing, retries and fallback
- Live streaming of agent steps and answer text (SSE)
- Conversation history and long-term task memory
- JWT auth, 3 roles, per-document permissions, user management, login rate limiting
- Execution traces, monitoring dashboard, optional LangSmith
- Alembic migrations, crash recovery, GitHub Actions CI
- Optional scaling: Redis + Celery workers, multiple app servers, dead-worker recovery
- 45-scenario evaluation suite

---

## 1. Prerequisites
| Tool | Version | Check with |
|---|---|---|
| Python | 3.11 or newer | `python --version` |
| Node.js | 20 or newer | `node --version` |
| Docker (only for Options B and C) | any recent | `docker --version` |

You do **not** need to install a database, Qdrant or Redis for Option A.

## 2. Unzip and open a terminal
Unzip `enterprise-ai-agent-v3.zip` into a **new, empty folder** (not over an older version), then open a terminal inside the `enterprise-ai-agent` folder.

---

## Option A: Run locally (easiest, start here)
Uses SQLite and embedded Qdrant. Nothing else to install.

### Step 1. Create the config file
```bash
# macOS / Linux
cp .env.example .env
# Windows (PowerShell)
copy .env.example .env
```

### Step 2. Build the frontend (once)
```bash
cd frontend
npm install
npm run build
cd ..
```

### Step 3. Install the backend
```bash
python -m venv .venv

# macOS / Linux
source .venv/bin/activate
# Windows (PowerShell)
.venv\Scripts\Activate.ps1
# Windows (cmd)
.venv\Scripts\activate.bat

pip install -r backend/requirements.txt
```

### Step 4. Start the app
```bash
uvicorn app.main:app --app-dir backend --port 8000
```
The first start downloads the BGE embedding model (about 130 MB) and creates the database, so it can take a minute. Wait for `Application startup complete`.

### Step 5. Open it
Go to **http://localhost:8000** and sign in:

| User | Password | Can do |
|---|---|---|
| admin | admin123 | Everything, sees all documents, manages users |
| manager | manager123 | Approve actions, monitoring, share documents |
| employee | employee123 | Chat, upload private files, request actions |

Try: *Analyze the monthly sales report and prepare a summary of the top-performing products.*

Stop the server with `Ctrl+C`. To start it again later, repeat only the activation line from Step 3 and then Step 4.

---

## Demo mode vs real AI
By default the app runs in **demo mode**: a rule-based stand-in replaces the LLM so you can try the whole workflow with no key. It only understands simple phrasings.

For real AI answers:
1. Get a free key at https://aistudio.google.com/apikey
2. Open `.env` and set:
   ```
   GOOGLE_API_KEY=your-key-here
   FAST_MODELS=gemini:gemini-flash-lite-latest,gemini:gemini-flash-latest
   STRONG_MODELS=gemini:gemini-flash-latest,gemini:gemini-flash-lite-latest
   ```
   Replace the existing `demo:rules` lines. For OpenAI use `OPENAI_API_KEY` and `openai:gpt-4o-mini`; for local Ollama use `ollama:qwen2.5:7b`.
3. Restart the server.

---

## Option B: Docker (PostgreSQL + Qdrant server)
```bash
cp .env.example .env
docker compose up --build
```
Open http://localhost:8000. The first build takes several minutes.

## Option C: Redis + workers (scaling)
Starts a load balancer, 2 app servers, 2 Celery workers, Redis, PostgreSQL and Qdrant:
```bash
cp .env.example .env
docker compose -f docker-compose.scale.yml up --build
# more workers:
docker compose -f docker-compose.scale.yml up --build --scale worker=5
```
Open http://localhost:8000.

**Without Docker:** run PostgreSQL, a Qdrant server and Redis yourself, set `DATABASE_URL`, `QDRANT_URL` and `REDIS_URL` in `.env`, start the app (Step 4), then in a second terminal with the virtualenv active:
```bash
cd backend
celery -A app.queue worker --pool=threads --concurrency=4 --loglevel=info
```
Setting `REDIS_URL` requires PostgreSQL and a Qdrant server; the app refuses to start with SQLite. Details: [docs/SCALING.md](docs/SCALING.md).

> The Docker options (B and C) were validated as config files and their services were tested directly, but the containers themselves have not been built end to end. If one fails, use Option A and send me the error.

---

## Production
Use `docker-compose.prod.yml` or `docker-compose.scale.yml` with these set in `.env`:
```
APP_ENV=production
JWT_SECRET=<generate: python -c "import secrets; print(secrets.token_urlsafe(48))">
ADMIN_PASSWORD=<10+ characters>
POSTGRES_PASSWORD=<letters and numbers>
```
In production no demo users are created, and the app refuses to start with a weak `JWT_SECRET`. Put HTTPS in front and follow the checklist in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Tests and evaluation
With the virtualenv active:
```bash
pytest backend/tests                    # 24 tests
python evaluation/run_eval.py           # 45 scenarios, offline demo model
python evaluation/run_eval.py --live    # with your configured real model
```
The offline results only prove the pipeline (routing, tools, permissions, approval gate). Faithfulness, relevancy, tokens and cost need `--live` with a real key. Reports are written to `evaluation/`.

## Troubleshooting
| Problem | Fix |
|---|---|
| Blank page or `{"detail":"Not Found"}` at `/` | The frontend isn't built. Run Step 2 |
| `ModuleNotFoundError` | The virtualenv isn't active, or `pip install` was skipped |
| `uvicorn: command not found` | Activate the virtualenv (Step 3) |
| Port 8000 already in use | Use `--port 8001` and open that port |
| Startup seems stuck on first run | It is downloading the embedding model. Wait, and check your internet |
| Embedded Qdrant "already accessed by another instance" | Only one process may use embedded Qdrant. Stop the other one, or use Option B/C |
| Changed `EMBEDDING_BACKEND` or model | Delete the `data/` folder so documents are re-indexed |
| Answers look simple or rule-based | You are in demo mode. Add a real key (see above) |
| Login says too many attempts | Wait 5 minutes |
| `REDIS_URL is set, so DATABASE_URL must be PostgreSQL` | Redis mode needs PostgreSQL and `QDRANT_URL` |
| Approved emails are not delivered | Without `SMTP_HOST` they are simulated. Set the SMTP variables in `.env` |

## Project layout
```
backend/app/          FastAPI, agents (LangGraph), tools, RAG, queue, auth
backend/migrations/   Alembic database migrations
backend/tests/        Automated tests
frontend/src/         React dashboard
evaluation/           Scenarios, runner, reports
deploy/               nginx load balancer config
docs/                 Architecture, API, deployment, scaling, demo script
```

## Docs
- [Architecture diagram](docs/architecture.png)
- [API documentation](docs/API.md) (live Swagger UI at http://localhost:8000/docs)
- [Project documentation](docs/DOCUMENTATION.md)
- [Deployment guide](docs/DEPLOYMENT.md)
- [Scaling guide: Redis + task queue](docs/SCALING.md)
- [Demo script](docs/DEMO.md)
- [Evaluation report](evaluation/evaluation_report.md)
