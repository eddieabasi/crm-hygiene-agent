# Tracing

Every run has one `traceId`. Spans form a tree: run → supervisor → agent → llm, tool, policy, approval, or notification.

The tracer uses `AsyncLocalStorage` so tool calls pick up the current agent span. Inputs and outputs are redacted before they are stored:

- Keys that look like tokens, secrets, passwords, or API keys become `[redacted]`.
- With `TRACE_PII_MODE=masked` (default), emails become `j***@domain` and phone numbers are masked.
- `TRACE_PII_MODE=full` keeps contact details and still strips secrets. Restrict that mode to operators who are allowed to see CRM PII.

Each agent returns a `reasoningSummary`: what it observed, which evidence ids it cited, which options it considered, and why it chose the action. The decision agent discards a model summary that cites unknown evidence ids and keeps the deterministic explanation instead. The exact structured output is stored on the LLM span after redaction.

Spans are written to the store before the span function resolves, so a finished invocation has a complete trace. Optional exporters:

- `LANGSMITH_API_KEY` posts a best-effort run to `https://api.smith.langchain.com/runs`. The payload is isolated in `src/tracing/exporters.ts` because that ingest shape can change.
- `OTEL_EXPORTER_OTLP_ENDPOINT` posts a minimal OTLP/JSON span. This is not a full protobuf exporter.

The trace UI is `/runs/[runId]/trace`. It filters by agent, kind, and errors, shows input, output, and reasoning, and downloads JSON from `GET /api/runs/[runId]/trace?download=1`. A running run can subscribe to `GET /api/runs/[runId]/trace/stream` (SSE). The proposal page shows the decision path: finding → evidence → policy → approval → action → audit, including the Notion sync status.
