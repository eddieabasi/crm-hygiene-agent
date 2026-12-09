import { after } from "next/server";
import { buildDeps } from "@/services/container";
import { expireApprovals } from "@/services/approval-service";
import { createRun, executeRun } from "@/services/run-service";
import { getStore } from "@/db";
import { getEnv } from "@/lib/env";
import { json } from "@/lib/http";
import { bearerToken } from "@/lib/security";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(request: Request): boolean {
  const secret = getEnv().CRON_SECRET;
  if (!secret) return false;
  return bearerToken(request.headers.get("authorization")) === secret;
}

export async function GET(request: Request) {
  if (!authorized(request)) return json({ error: { code: "unauthorized", message: "Invalid cron secret" } }, 401);
  const store = await getStore();
  const deps = await buildDeps(store);
  const expired = await expireApprovals(deps);
  const run = await createRun(deps, { trigger: "cron", startedBy: "cron", dryRun: deps.settings.dryRun });
  const bound = await buildDeps(store, run);
  after(async () => {
    await executeRun(bound, run.id);
  });
  return json({ runId: run.id, expired });
}
