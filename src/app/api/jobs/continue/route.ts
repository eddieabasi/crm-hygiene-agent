import { z } from "zod";
import { buildDeps } from "@/services/container";
import { executeRun } from "@/services/run-service";
import { getStore } from "@/db";
import { getEnv } from "@/lib/env";
import { fail, json, readJson } from "@/lib/http";
import { bearerToken } from "@/lib/security";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const env = getEnv();
    if (!env.INTERNAL_JOB_SECRET || bearerToken(request.headers.get("authorization")) !== env.INTERNAL_JOB_SECRET) {
      return json({ error: { code: "unauthorized", message: "Invalid internal secret" } }, 401);
    }
    const body = await readJson(request, z.object({ runId: z.string().optional() }));
    const store = await getStore();
    const targets = body.runId
      ? [await store.getRun(body.runId)].filter((run) => run !== null)
      : (await store.listRuns(20)).filter((run) => run.status === "running" || run.status === "queued");
    const results = [];
    for (const run of targets) {
      const deps = await buildDeps(store, run);
      results.push(await executeRun(deps, run.id));
    }
    return json({ runs: results.map((run) => ({ id: run.id, status: run.status })) });
  } catch (error) {
    return fail(error);
  }
}
