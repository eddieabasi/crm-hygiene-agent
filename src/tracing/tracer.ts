import { AsyncLocalStorage } from "node:async_hooks";
import type { CrmStore } from "@/db/store";
import { newId } from "@/lib/ids";
import { redact, type PiiMode } from "@/tracing/redaction";
import { exportSpan } from "@/tracing/exporters";
import type { TraceSpan } from "@/types/domain";

export interface SpanStoreContext {
  spanId: string;
  traceId: string;
  runId: string;
}

export const spanContext = new AsyncLocalStorage<SpanStoreContext>();

export interface SpanOptions {
  name: string;
  kind: TraceSpan["kind"];
  agent?: string | null;
  input?: unknown;
  metadata?: Record<string, unknown>;
  parentSpanId?: string | null;
}

export class Tracer {
  constructor(
    private store: CrmStore,
    private opts: { runId: string; traceId: string; piiMode: PiiMode },
  ) {}

  currentParent(): string | null {
    return spanContext.getStore()?.spanId ?? null;
  }

  async span<T>(options: SpanOptions, fn: () => Promise<T>): Promise<T> {
    const parentSpanId = options.parentSpanId === undefined ? this.currentParent() : options.parentSpanId;
    const span: TraceSpan = {
      id: newId(),
      parentSpanId,
      runId: this.opts.runId,
      traceId: this.opts.traceId,
      kind: options.kind,
      name: options.name,
      agent: options.agent ?? null,
      status: "running",
      startedAt: new Date().toISOString(),
      endedAt: null,
      durationMs: null,
      input: redact(options.input ?? null, this.opts.piiMode),
      output: null,
      error: null,
      metadata: redact(options.metadata ?? {}, this.opts.piiMode) as Record<string, unknown>,
    };
    await this.store.insertSpan(span);
    const started = Date.now();
    try {
      const output = await spanContext.run(
        { spanId: span.id, traceId: this.opts.traceId, runId: this.opts.runId },
        fn,
      );
      const ended = this.finish(span, started, "ok", output, null);
      await this.store.updateSpan(span.id, ended);
      void exportSpan({ ...span, ...ended });
      return output;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const ended = this.finish(span, started, "error", null, message);
      await this.store.updateSpan(span.id, ended);
      void exportSpan({ ...span, ...ended });
      throw error;
    }
  }

  private finish(
    span: TraceSpan,
    started: number,
    status: "ok" | "error",
    output: unknown,
    error: string | null,
  ): Partial<TraceSpan> {
    return {
      status,
      output: redact(output ?? null, this.opts.piiMode),
      error,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      metadata: span.metadata,
    };
  }
}
