# API documentation

Interactive Swagger UI: `http://localhost:8000/docs` · ReDoc: `/redoc`

All endpoints except login and health need `Authorization: Bearer <token>`.

| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/api/auth/login` | public | `{username, password}` → `{token, username, role}` |
| GET | `/api/health` | public | Health check |
| GET | `/api/documents` | manager, admin | Documents visible to the caller (employees get 403) |
| POST | `/api/documents` | manager, admin | Multipart: `file`, `visibility` = `private` \| `managers` \| `company` |
| DELETE | `/api/documents/{id}` | owner (manager), any (admin) | Delete file and its vectors |
| POST | `/api/tasks` | any | `{query, conversation_id?}` → `202 {id, conversation_id}`; runs in the background |
| GET | `/api/tasks` | any | Caller's task history |
| GET | `/api/tasks/{id}` | owner, admin | Status, answer, citations, execution logs, approvals |
| GET | `/api/approvals` | manager, admin | Proposed actions |
| POST | `/api/approvals/{id}` | manager, admin | `{approve: bool, payload?}`; `payload` can edit an email draft. `409` if already decided |
| GET | `/api/metrics` | manager, admin | Success rate, latency, tokens, cost, tool stats, recent errors |

Task status: `running` → `completed` | `awaiting_approval` | `failed`.

Approval status: `pending` → `executed` | `rejected` | `failed`.

## Added in v2

| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/api/tasks/{id}/cancel` | owner, admin | Stop a running task (keeps the partial answer, status `cancelled`) |
| DELETE | `/api/conversations/{id}` | owner, admin | Delete a conversation: scrubs content and trace, forgets memory, rejects pending approvals |
| GET | `/api/tasks/{id}/stream` | owner, admin | Server-Sent Events: status, logs and the partial answer, live |
| POST | `/api/auth/password` | any | `{current, new}`; revokes older tokens, returns a new one |
| GET | `/api/users` | admin | List users |
| POST | `/api/users` | admin | `{username, password, role}` |
| PATCH | `/api/users/{id}` | admin | `{role?, active?, password?}`; revokes that user's tokens |
| GET | `/api/ready` | public | Readiness: database and Qdrant; `503` if either is down |

Sharing a document as `company` or `managers` requires the manager or admin role.
`429` is returned after 5 failed logins in 5 minutes, or when a user already has 3 tasks running.
