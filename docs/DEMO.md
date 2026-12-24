# Final demonstration script (about 6 minutes)

1. **Login** as `employee / employee123`. Point out there is no Documents, Approvals or Monitoring tab (role-based access).
2. **RAG with citations**: ask *How many days of annual leave do employees get?* Expand the citation to show file and page.
3. **Document permissions**: ask *What is the software engineer salary band?* The employee does not get it. (Show later that a manager does.)
4. **Multi-agent flow**: ask *Analyze the monthly sales report and prepare a summary of the top-performing products.* Walk through the trace: Supervisor → Data Analyst → Verification → Report.
5. **Role restriction**: as employee, ask *List all customers*. It is refused, because customer data is for managers. Sign in as `manager / manager123` for the next steps.
5b. **Human in the loop** (manager): ask *Update customer 2 status to active*. Then ask *List all customers*: it is still `pending`.
6. **Approve**: sign in as `manager / manager123` → Approvals → Approve. Ask *List all customers* again: now it is `active`.
7. **Email**: ask *Draft an email to ravi@example.com about the Friday meeting*. Edit the draft on the Approvals page, then reject or approve it.
8. **Failure handling**: ask *Update customer 999 status to active*. Show the red failed tool call in the trace; the app keeps working.
9. **Monitoring**: open the dashboard: success rate, latency, tokens, cost, tool calls.
10. **Evaluation**: open `evaluation/evaluation_report.md`.
