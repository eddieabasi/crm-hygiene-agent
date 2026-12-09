import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ runId: string }> }) {
  try {
    await requireUser();
    const { runId } = await context.params;
    const store = await getStore();
    const run = await store.getRun(runId);
    if (!run) throw new AppError(404, "not_found", "Run not found");
    const [findings, proposals] = await Promise.all([store.listFindings(runId), store.listProposals({ runId })]);
    return json({ run, findings, proposals });
  } catch (error) {
    return fail(error);
  }
}
