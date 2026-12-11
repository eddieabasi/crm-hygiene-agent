# CRM Hygiene Agent

Production-ready agentic CRM Hygiene system for HubSpot. Multi-agent LangGraph workflow with full traceability of reasoning and tool calls. Deployable on Vercel. Integrations: HubSpot, Notion, Slack, Email.

The agent scans HubSpot companies and contacts, finds hygiene problems with deterministic detectors, gathers evidence, and either applies a high-confidence low-severity fix or asks a person to approve it. No CRM write happens without a recorded decision, a policy evaluation, and an audit row. Merges, deletes, owner changes, and lifecycle changes always wait for a person.

## Features

- Multi-agent workflow: Scan, Research, Decision, Action, Audit, coordinated by a supervisor.
- Full trace of each step, tool call, policy check, and write, viewable in the dashboard.
- Confidence and severity routing between auto-execute, human approval, and blocked.
- Notion pages for the audit log, proposals, and evidence, with retry if Notion is down.
- Slack approval messages and a signed email confirmation flow.
- Dry-run by default, an automation kill switch, idempotent writes, and rollback snapshots.

## Architecture

```mermaid
flowchart LR
  UI[Next.js Dashboard] --> API[Route handlers]
  CRON[Vercel schedule] --> API
  API --> GRAPH[LangGraph supervisor]
  GRAPH --> SCAN[Scan]
  GRAPH --> RESEARCH[Research]
  GRAPH --> DECISION[Decision]
  GRAPH --> ACTION[Action]
  GRAPH --> AUDIT[Audit]
  ACTION --> POLICY[Policy engine]
  POLICY --> HS[(HubSpot)]
  GRAPH --> DB[(Postgres)]
  AUDIT --> NOTION[(Notion)]
  API --> SLACK[(Slack)]
  API --> EMAIL[(Resend)]
```

The supervisor does not touch the CRM. It picks the next worker from state:

1. **Scan** pages companies and contacts and runs the detectors.
2. **Research** re-reads records, associations, duplicates, and property history, and cites evidence ids.
3. **Decision** accepts or rejects a deterministic candidate and writes a short rationale. Field values come from the detectors, not from the model.
4. **Action** executes only after policy says `auto_execute` or a person approves. It re-reads the record first.
5. **Audit** writes Postgres first, then Notion, Slack, and email. A Notion failure stays `pending` and can be retried.

Details and the continuation design are in [docs/architecture.md](docs/architecture.md).

## How decisions are routed

| Outcome | When |
|---|---|
| `auto_execute` | Confidence ≥ 0.90, severity and risk are low, the action is on the allowlist (formatting, phone, domain, or an exact-domain association), the record is unchanged, and the kill switch is off. |
| `needs_approval` | Any other actionable proposal. Always for merge, delete, owner reassignment, lifecycle, email, and owner fields. |
| `blocked` | Kill switch, merges while `ALLOW_MERGE=false`, or deletes. |
| `no_action` | The decision was to change nothing. |

`DRY_RUN=true` (the default) records what would have been written and does not call HubSpot write APIs. See [docs/policy.md](docs/policy.md).

## Traceability

Each run has a `traceId`. Spans store redacted inputs and outputs, the prompt version, token usage when the live model is used, tool side effects, policy rule results, and a `reasoningSummary` a reviewer can read. Open `/runs/[runId]/trace`, filter by agent or errors, or download the JSON. Masked PII is the default. See [docs/tracing.md](docs/tracing.md).

## Tech stack

Next.js App Router, TypeScript, Tailwind CSS, LangGraph JS (`StateGraph`, Postgres checkpointer, `interrupt`), xAI Grok through the OpenAI-compatible API (`https://api.x.ai/v1`, model `grok-4.7`), Drizzle ORM and Postgres, `@hubspot/api-client`, `@notionhq/client`, `@slack/web-api`, Resend and React Email, Zod, Pino, Vitest, and Playwright.

The UI primitives live in `src/components/ui.tsx` (badges, cards, empty states) and are styled with Tailwind. They follow the copy-in style of shadcn/ui rather than the upstream CLI registry.

## Project structure

```
src/app            dashboard and route handlers
src/agents         supervisor graph, workers, prompts
src/detectors      deterministic hygiene checks
src/policy         policy engine
src/tools          traced HubSpot tool catalog
src/integrations   live and mock clients
src/tracing        tracer, redaction, optional exporters
src/db             Drizzle schema, Postgres store, memory store
src/emails         React Email templates
scripts            notion setup, local scan, migrations
drizzle            SQL migrations
tests              unit, integration, Playwright smoke
docs               architecture, tracing, policy, deployment
```

## Getting started

Prerequisites: Node.js 22+, npm. Postgres is optional for local mock mode.

```bash
npm install
cp .env.example .env.local
# Mock mode needs no vendor keys. Dev login (empty ADMIN_PASSWORD_HASH):
#   ADMIN_EMAIL when set, otherwise admin@localhost / dev-admin-password
npm run dev
```

Open http://localhost:3000, sign in with the email shown on the login banner (from `ADMIN_EMAIL`, or `admin@localhost` when unset), and choose **Run hygiene scan**. The scan uses the fixture portal (companies and contacts that cover the issue catalog) and writes nothing to HubSpot.

Apply database migrations when `DATABASE_URL` is set:

```bash
npm run db:setup
```

Run a scan from the CLI (persists to `.data/store.json` when there is no database):

```bash
npm run seed
npm run scan
```

`npm run seed` prints the fixture counts. `npm run scan` executes the graph in dry-run.

To load labeled HubSpot records for approval and update coverage, set `HUBSPOT_ACCESS_TOKEN` and run `npm run seed:coverage`. The script reuses records that already exist. Results from the portal coverage pass are in [docs/crm-coverage-report.md](docs/crm-coverage-report.md).

## Integration setup

### HubSpot private app

Token: `HUBSPOT_ACCESS_TOKEN`. Portal id: `HUBSPOT_PORTAL_ID` (used for record links).

Scopes:

- `crm.objects.contacts.read`
- `crm.objects.contacts.write`
- `crm.objects.companies.read`
- `crm.objects.companies.write`
- `crm.objects.owners.read`
- `crm.schemas.contacts.read`
- `crm.schemas.companies.read`
- `crm.objects.tasks.write`

Search is capped at 100 records per page (the tool schema maximum; HubSpot's search docs allow up to 200). The client limits itself to about 4 search requests per second and 8 general requests per second, and retries 429s. Contact-to-company association type `279` is the unlabeled association and `1` is primary. Task association type ids `204` (task to contact) and `192` (task to company) are the usual HubSpot defaults; a portal with custom labels may need those ids changed in `src/integrations/hubspot/live-client.ts`.

Property history uses `propertiesWithHistory`. If the call fails, research records that history is unavailable and continues.

### Notion

Share a parent page with the integration. Then:

```bash
NOTION_API_KEY=secret NOTION_PARENT_PAGE_ID=page_id npm run notion:setup
```

The script creates three databases with `initial_data_source.properties` (Notion SDK 5 / the 2026 data-source API) when the env ids are empty, and prints the ids to set:

- **Audit Log** — Event (title), Run ID, Actor, Object, Action, Result, Timestamp, Trace Link
- **Proposals** — Proposal (title), Proposal ID, Issue Type, Object, Diff, Confidence, Severity, Routing, Status, Approver, Reasoning, Trace Link
- **Evidence** — Evidence (title), Finding, Source, Field, Value, Observed At, Proposal

`POST /api/notion/resync` retries audit rows still marked `pending`.

### Slack

Bot scopes: `chat:write`, `chat:write.public`. Set the interactivity request URL to `https://<your-domain>/api/slack/interactions`. The handler checks the signing secret, rejects timestamps older than five minutes, and dedupes retries with the action timestamp. Only user ids in `SLACK_APPROVER_USER_IDS` (or the settings list) can approve. After a decision the message is replaced so it cannot be actioned again.

### Resend

Verify a domain, set `EMAIL_FROM`, and list recipients in `EMAIL_NOTIFY_TO` or in Settings. Templates: run summary, approval request, decision result, and failure. Each has HTML and plain text. Brand color, sender name, logo, footer, and reply-to come from settings. Approval email links open a confirmation page; the GET does not change state. The form POST consumes a signed, expiring, single-use token.

## Environment variables

| Name | Purpose |
|---|---|
| `APP_BASE_URL` | Links in Slack, email, and traces |
| `AUTH_SECRET` | Session and email-token HMAC |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH` | Dashboard login (bcrypt). Mock mode with empty hash uses `ADMIN_EMAIL` or `admin@localhost` / `dev-admin-password` |
| `DATABASE_URL` | Postgres. Empty uses the local JSON store |
| `LLM_PROVIDER`, `XAI_API_KEY`, `XAI_BASE_URL`, `LLM_MODEL` | xAI Grok. Default model `grok-4.7` |
| `HUBSPOT_ACCESS_TOKEN`, `HUBSPOT_PORTAL_ID` | HubSpot private app |
| `NOTION_*` | Integration token, parent page, three database ids |
| `SLACK_*` | Bot token, signing secret, channel, approver ids |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `EMAIL_NOTIFY_TO` | Email |
| `DRY_RUN`, `AUTOMATION_KILL_SWITCH`, `AUTO_EXECUTE_MIN_CONFIDENCE`, `ALLOW_MERGE`, `APPROVAL_EXPIRY_DAYS` | Safety |
| `CRON_SECRET`, `INTERNAL_JOB_SECRET` | Schedule and continuation auth |
| `TRACE_PII_MODE`, `LANGSMITH_*`, `OTEL_EXPORTER_OTLP_ENDPOINT` | Tracing |
| `INTEGRATION_MODE` | `mock` (default) or `live` |

Never commit `.env` files. Secrets are read on the server only. Live mode fails the operation with the names of missing variables, not their values. In mock mode with no admin hash, the dev login above is enabled and the UI says so.

## Deployment on Vercel

See [docs/deployment.md](docs/deployment.md). Short version: connect the repo, set env per environment, run `npm run db:setup` as a release step, deploy, and check `/api/health`. Schedules call the daily scan and the continuation route. Preview should stay on dry-run.

## Safety

- Dry-run defaults on. The environment flag wins over the dashboard.
- Kill switch stops CRM writes immediately.
- Merges are off unless `ALLOW_MERGE=true`. Deletes are not enabled.
- Writes go through the action executor only, with an idempotency key (`proposalId` + action version), an optimistic concurrency check, and a rollback snapshot of the previous values.
- Slack signatures, cron secrets, and internal job secrets are verified. Email actions require a confirmation POST.
- CRM text is untrusted data. It cannot change prompts or policy.
- Traces, logs, and API errors do not include tokens. PII is masked by default.

## Testing

```bash
npm test          # Vitest: detectors, policy, redaction, signatures, tokens, graph, Notion retry, 429s, migrations
npm run lint
npm run typecheck
npm run build
npm run test:e2e  # Playwright smoke: sign in, scan, open a trace, approve
```

Dry-run tests assert the mock HubSpot client recorded no write calls.

## Assumptions

- Supervisor routing is a `StateGraph`, not `@langchain/langgraph-supervisor`, because that package routes with an LLM.
- Long work uses batched continuation (`/api/jobs/continue` plus a 15-minute schedule) rather than Vercel Workflows, so local, CI, and Vercel runs share one code path. Workflows are the upgrade if a run must sleep for days inside the platform.
- `vercel.json` uses `schedules` (current Vercel config). Legacy `crons` is still documented by Vercel and was not duplicated, so the scan is not invoked twice.
- xAI chat completions accept `response_format.type = json_schema`. The client falls back to `json_object` if the schema is rejected.
- LangSmith and OTLP exports are best-effort and isolated. The UI reads the app's own span store.
- Notion database creation follows the SDK 5 `initial_data_source` shape.
- Without `DATABASE_URL`, state is a JSON file. Do not use that in production.

## Known limitations

- A run scans up to `maxRecords` (default 200) and detects duplicates inside that batch.
- Approval resume prefers the approval service. Checkpoint resume is idempotent but not required for correctness across serverless isolates.
- Rate limits for login and Slack are in-memory per instance.
- The model is not allowed to choose HubSpot field values. Ambiguous cases are queued for a person.
- One CRM: HubSpot. `HubSpotClient` is the adapter boundary for a later CRM.

## Roadmap

- A second CRM behind the same client interface.
- Vercel Workflows as an optional durable runner.
- Richer owner matching than a single default owner id.
- Portal-specific association type ids in settings.

## License

MIT. See [LICENSE](LICENSE).
