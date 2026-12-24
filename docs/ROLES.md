# Roles and access

| Capability | Employee | Manager | Admin |
|---|---|---|---|
| Ask questions, analyze files, draft emails (email still needs approval) | Yes | Yes | Yes |
| See the Documents section (list, upload, delete) | **No** | Yes | Yes |
| Read company documents | Yes | Yes | Yes |
| Read `managers` documents | No | Yes | Yes |
| Read another user's private document | No | No | **Yes (admin reads everything)** |
| Open any user's task, approve any request | No | Reviews only what it may read | **Yes** |
| Stop own running task / delete own conversation | Yes | Yes | Yes, and any user's |
| Upload `private` documents | No | Yes | Yes |
| Upload `managers` / `company` documents | No | Yes | Yes |
| Delete documents | No | Own only | Any (moderation) |
| Read customer records / propose a change | **Denied** | Yes | Yes |
| Approve or reject actions | No | Yes | Yes |
| Monitoring page | No | Yes | Yes |
| Manage users | No | No | Yes |
| Open another user's task or answer | No | No | No |

Rules are enforced in code (documents in `rag.visible_documents`, customers in `tools._customer_access`, tasks in `main.get_task`), not only in prompts. When an employee asks for customer data, the tool refuses, no approval is created, and the answer says their role is not allowed and to ask a manager.

Employees have no Documents section: the tab is hidden and `/api/documents` returns 403 for them. They still get answers from `company` documents through the assistant. Files a manager or admin uploads as `private` are readable only by that person, plus the admin, who can read everything. Use `private` for admin-only material such as board papers.

## Stop and delete

- **Stop** (red button next to Send while the assistant runs): the agents stop at their next step, the partial answer is kept and the task shows `cancelled`. A late result from a worker never overwrites it.
- **Delete conversation** (trash icon in the history list): answers, agent trace and the saved memory are erased, pending approvals in it are rejected, and approval records stay as the audit trail. Owners delete their own; admins can delete any.
