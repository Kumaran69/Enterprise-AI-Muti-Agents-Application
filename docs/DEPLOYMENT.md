# Deployment and operations

## Option A: VPS with Docker (recommended)
```bash
cp .env.example .env
# edit .env: model key, JWT_SECRET, ADMIN_PASSWORD, POSTGRES_PASSWORD
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```
Put a TLS proxy (Caddy, nginx or your cloud load balancer) in front of port 8000. Disable response buffering for `/api/tasks/*/stream`.

## Option B: Render
1. Push the repo to GitHub.
2. Create a cluster at https://cloud.qdrant.io and copy its URL and API key.
3. Render: **New -> Blueprint** -> your repo. It reads `render.yaml`.
4. Fill in `ADMIN_PASSWORD`, `GOOGLE_API_KEY`, `QDRANT_URL`, `QDRANT_API_KEY`.
5. Attach a persistent disk for uploads and set `UPLOAD_DIR` to a folder on it, otherwise uploaded files are lost on redeploy. Use an instance with 1 GB+ RAM for the embedding model.

## Go-live checklist
- [ ] `APP_ENV=production` (no demo users are created; a weak `JWT_SECRET` stops startup)
- [ ] `JWT_SECRET` from `python -c "import secrets; print(secrets.token_urlsafe(48))"`
- [ ] Strong `ADMIN_PASSWORD`; create real users on the Users page
- [ ] A real model configured, and `python evaluation/run_eval.py --live` reviewed
- [ ] HTTPS in front of the app
- [ ] SMTP configured and tested with your own address first
- [ ] Database backups scheduled
- [ ] Exactly **one** app instance / uvicorn worker, unless Redis is enabled (see [SCALING.md](SCALING.md))

## Runbook
| Situation | What to do |
|---|---|
| Is it up? | `GET /api/health` (process), `GET /api/ready` (database + Qdrant) |
| A task failed | Open its execution trace, or Monitoring -> Recent failures |
| Server restarted mid-task | The task is marked failed automatically; run it again |
| Approval says "restarted during execution" | Check whether the email/change happened **before** asking again |
| Employee left | Users -> Deactivate. Their sessions end immediately |
| Backup | `docker compose exec db pg_dump -U postgres agent > backup.sql`, plus the `appdata` and `qdrantdata` volumes |
