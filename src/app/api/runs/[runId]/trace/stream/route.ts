import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(_request: Request, context: { params: Promise<{ runId: string }> }) {
  const user = await requireUser().catch(() => null);
  if (!user) return new Response("unauthorized", { status: 401 });
  const { runId } = await context.params;
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    start(controller) {
      const send = async () => {
        const store = await getStore();
        const run = await store.getRun(runId);
        if (!run) {
          controller.close();
          return;
        }
        const spans = await store.listSpans(run.traceId);
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(spans)}\n\n`));
        if (run.status === "completed" || run.status === "failed" || run.status === "cancelled" || run.status === "waiting_approval") {
          clearInterval(timer);
          controller.close();
        }
      };
      void send();
      timer = setInterval(() => void send(), 1000);
    },
    cancel() {
      clearInterval(timer);
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
