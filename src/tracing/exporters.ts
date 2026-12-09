import { logger } from "@/lib/logger";
import type { TraceSpan } from "@/types/domain";

/**
 * Best-effort exports. The Postgres/memory trace store remains the UI source of truth.
 * LangSmith payload shape follows the public POST /runs contract as of 2026 and is isolated
 * here because the ingest schema can change. OTLP is a minimal JSON span export, not a full
 * OTLP protobuf client.
 */
export async function exportSpan(span: TraceSpan): Promise<void> {
  const tasks: Promise<void>[] = [];
  if (process.env.LANGSMITH_API_KEY) tasks.push(exportLangSmith(span));
  if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) tasks.push(exportOtlp(span));
  await Promise.all(tasks);
}

async function exportLangSmith(span: TraceSpan): Promise<void> {
  try {
    const response = await fetch("https://api.smith.langchain.com/runs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.LANGSMITH_API_KEY ?? "",
      },
      body: JSON.stringify({
        id: span.id,
        name: span.name,
        run_type: span.kind === "llm" ? "llm" : span.kind === "tool" ? "tool" : "chain",
        start_time: span.startedAt,
        end_time: span.endedAt,
        inputs: span.input,
        outputs: span.output,
        error: span.error,
        parent_run_id: span.parentSpanId,
        session_name: process.env.LANGSMITH_PROJECT ?? "crm-hygiene-agent",
        extra: { metadata: span.metadata },
      }),
    });
    if (!response.ok) logger.warn({ status: response.status }, "langsmith export failed");
  } catch (error) {
    logger.warn({ err: error }, "langsmith export failed");
  }
}

async function exportOtlp(span: TraceSpan): Promise<void> {
  try {
    const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? "";
    const url = endpoint.endsWith("/v1/traces") ? endpoint : `${endpoint.replace(/\/$/, "")}/v1/traces`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        resourceSpans: [
          {
            resource: { attributes: [{ key: "service.name", value: { stringValue: "crm-hygiene-agent" } }] },
            scopeSpans: [
              {
                spans: [
                  {
                    traceId: span.traceId.replace(/-/g, "").padEnd(32, "0").slice(0, 32),
                    spanId: span.id.replace(/-/g, "").slice(0, 16).padEnd(16, "0"),
                    name: span.name,
                    startTimeUnixNano: String(Date.parse(span.startedAt) * 1_000_000),
                    endTimeUnixNano: String(Date.parse(span.endedAt ?? span.startedAt) * 1_000_000),
                    attributes: [{ key: "crm.run_id", value: { stringValue: span.runId } }],
                  },
                ],
              },
            ],
          },
        ],
      }),
    });
    if (!response.ok) logger.warn({ status: response.status }, "otlp export failed");
  } catch (error) {
    logger.warn({ err: error }, "otlp export failed");
  }
}
