import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ runId: string }> }) {
  try {
    await requireUser();
    const { runId } = await context.params;
    const store = await getStore();
    const run = await store.getRun(runId);
    if (!run) throw new AppError(404, "not_found", "Run not found");
    const spans = await store.listSpans(run.traceId);
    const download = new URL(request.url).searchParams.get("download");
    if (download) {
      return new Response(JSON.stringify({ runId, traceId: run.traceId, spans }, null, 2), {
        headers: {
          "content-type": "application/json",
          "content-disposition": `attachment; filename="trace-${runId}.json"`,
        },
      });
    }
    return json({ runId, traceId: run.traceId, spans });
  } catch (error) {
    return fail(error);
  }
}
