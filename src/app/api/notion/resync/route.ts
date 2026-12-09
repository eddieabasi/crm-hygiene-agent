import { syncNotionEntry } from "@/agents/audit";
import { buildDeps } from "@/services/container";
import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";
import { fail, json } from "@/lib/http";
import { getEnv } from "@/lib/env";

export async function POST() {
  try {
    await requireUser();
    const store = await getStore();
    const deps = await buildDeps(store);
    const pending = await store.listAudit({ notionSyncStatus: "pending" });
    for (const entry of pending) {
      await syncNotionEntry(deps, entry, `${getEnv().APP_BASE_URL}/runs/${entry.runId}/trace`);
    }
    return json({ retried: pending.length });
  } catch (error) {
    return fail(error);
  }
}
