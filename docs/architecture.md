# Architecture

CRM Hygiene Agent is a Next.js App Router application. A LangGraph supervisor routes five workers. Deterministic code finds issues and decides what is allowed to write. The model explains and may accept or reject a candidate. It cannot invent CRM values.

## Runtime

1. `POST /api/runs`, the dashboard, the CLI, or the daily schedule creates a `runs` row and returns `runId`.
2. Execution continues after the response (`after` on Vercel, or inline in the CLI).
3. The supervisor routes Scan → Research → Decision → Action → Notify → Approval interrupt → Audit.
4. Each worker reads and writes the application store. The LangGraph checkpoint stores only the routing cursor (`runId`, `paused`, `route`) so a batch can resume.
5. When the invocation budget (20 seconds) or page cursor is exhausted, the scan pauses and the run stays `running`. The next call to `POST /api/jobs/continue`, or the 15-minute continuation schedule, starts a new thread from the saved cursor.
6. Proposals that need a person interrupt the graph. The approval service is the durable executor: dashboard, Slack, and the email confirmation form all call it. Resuming the checkpoint is best-effort and idempotent.

Vercel Workflows can pause for days inside the platform. This repo uses store-backed continuation instead so the same code runs in CI, locally, and on Vercel without a second runtime. Individual invocations stay within the function duration configured in `vercel.json` (300 seconds on the long routes; the default platform limit is 300 seconds, 800 on Pro).

## Supervisor

Routing is code, not an LLM. `@langchain/langgraph-supervisor` is an LLM router, so it is not used. The supervisor records the next node and the reason on a trace span. A worker failure is caught per record. A thrown worker is retried by the caller up to the graph's own error path, which marks the run failed without dropping already stored findings.

## Safety boundary

Only the action executor calls write tools, and only after the policy engine returns `auto_execute` or a human sets `approved`. Dry-run returns a tool span with status `dry_run` and does not call the HubSpot client. The kill switch and `ALLOW_MERGE=false` are enforced in code. Record text is passed inside `<data>` tags and is never treated as instructions.

## Integrations

Each vendor has a live client and a mock. `INTEGRATION_MODE=mock`, or a missing credential, selects the mock. HubSpot's live client uses `@hubspot/api-client`, spaces search calls (~4/s) and general calls (~8/s), and retries HTTP 429 using `Retry-After` or exponential backoff with jitter.

## Data

Postgres via Drizzle is the production store, including runs, findings, evidence, proposals, approvals, action results, traces, audit rows, notifications, settings, and webhook dedupe. LangGraph checkpoint tables are created by `PostgresSaver.setup()` in `npm run db:setup`, not on every cold start. Without `DATABASE_URL`, a JSON file at `.data/store.json` keeps local mock runs.
