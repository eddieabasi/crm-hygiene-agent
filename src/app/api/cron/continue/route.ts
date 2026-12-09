import { after } from "next/server";
import { buildDeps } from "@/services/container";
import { executeRun } from "@/services/run-service";
import { getStore } from "@/db";
import { getEnv } from "@/lib/env";
import { json } from "@/lib/http";
import { bearerToken } from "@/lib/security";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = getEnv().CRON_SECRET;
  if (!secret || bearerToken(request.headers.get("authorization")) !== secret) {
    return json({ error: { code: "unauthorized", message: "Invalid cron secret" } }, 401);
  }
  const store = await getStore();
  const runs = (await store.listRuns(50)).filter((run) => run.status === "running" || run.status === "queued");
  after(async () => {
    for (const run of runs) {
      const deps = await buildDeps(store, run);
      await executeRun(deps, run.id);
    }
  });
  return json({ continued: runs.map((run) => run.id) });
}
