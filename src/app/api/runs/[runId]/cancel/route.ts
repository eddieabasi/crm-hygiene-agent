import { buildDeps } from "@/services/container";
import { cancelRun } from "@/services/run-service";
import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";
import { fail, json } from "@/lib/http";

export async function POST(_request: Request, context: { params: Promise<{ runId: string }> }) {
  try {
    await requireUser();
    const { runId } = await context.params;
    const store = await getStore();
    const deps = await buildDeps(store);
    const run = await cancelRun(deps, runId);
    return json({ run });
  } catch (error) {
    return fail(error);
  }
}
