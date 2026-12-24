# Scaling with Redis and a task queue

## How it works
```
                 ┌──────────────┐
 browser ──────▶ │ load balancer│
                 └──────┬───────┘
              ┌─────────┴─────────┐
              ▼                   ▼
         app server 1        app server 2      FastAPI: auth, API, live streams
              └─────────┬─────────┘
                        ▼
                      Redis                    job queue, live answer text,
                        │                      login lockouts, worker heartbeats
              ┌─────────┴─────────┐
              ▼                   ▼
          worker 1            worker 2         Celery: runs the LangGraph agents
              └─────────┬─────────┘
                        ▼
               PostgreSQL + Qdrant
```

Without `REDIS_URL` the app runs exactly as before, in one process. Setting `REDIS_URL` switches on the queue.

## Run it with Docker
```bash
docker compose -f docker-compose.scale.yml up --build
# more workers
docker compose -f docker-compose.scale.yml up --build --scale worker=5
```
Open http://localhost:8000.

## Run it without Docker
You need PostgreSQL, a Qdrant server and Redis running. In `.env`:
```
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/agent
QDRANT_URL=http://localhost:6333
REDIS_URL=redis://localhost:6379/0
```
Then, in two terminals with the virtualenv active:
```bash
# terminal 1: app
uvicorn app.main:app --app-dir backend --port 8000

# terminal 2: worker (start the app once first, it creates the tables)
cd backend
celery -A app.queue worker --pool=threads --concurrency=4 --loglevel=info
```

## What happens when things fail
| Failure | Result |
|---|---|
| No worker is running | Tasks wait in the queue and run when a worker starts |
| Worker dies while answering a question | Missed heartbeat is detected and another worker retries it once |
| Worker dies after it drafted an email or proposed a change | **Not retried**, to avoid duplicate actions. The task is marked failed for a person to review |
| Worker dies holding tasks it had reserved but not started | They are re-sent. An atomic claim in PostgreSQL makes duplicate messages harmless |
| A worker that was presumed dead comes back | Its late result is discarded (attempt number check) |
| One app server dies | Running tasks are unaffected. Other servers keep serving |
| Redis is down | `/api/ready` returns 503 and new tasks are refused with a clear message |

## Settings
| Variable | Default | Meaning |
|---|---|---|
| `REDIS_URL` | empty | Enables the queue |
| `HEARTBEAT_TTL` | 20 | Seconds of silence before a worker is presumed dead |
| `REQUEUE_AFTER` | 25 | Seconds a task may wait unclaimed before its message is re-sent |

## Limits
- App servers and workers must see the same `UPLOAD_DIR`. The compose file uses a shared volume, which covers one machine. Across several machines, use NFS or move uploads to S3.
- Redis, PostgreSQL and Qdrant are single instances here. For high availability use their managed or replicated versions.
