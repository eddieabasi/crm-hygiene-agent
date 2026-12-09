import { after } from "next/server";
import { z } from "zod";
import { buildDeps } from "@/services/container";
import { createRun, executeRun } from "@/services/run-service";
import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";
import { fail, json, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
  scope: z.object({
    objectTypes: z.array(z.enum(["contact", "company"])).optional(),
    since: z.string().nullable().optional(),
    maxRecords: z.number().int().positive().max(5000).optional(),
  }).optional(),
  dryRun: z.boolean().optional(),
});

export async function GET() {
  try {
    await requireUser();
    const runs = await (await getStore()).listRuns(100);
    return json({ runs });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request, bodySchema);
    const store = await getStore();
    const seeded = await buildDeps(store);
    const run = await createRun(seeded, {
      trigger: "manual",
      startedBy: user.email,
      dryRun: body.dryRun,
      scope: body.scope,
    });
    const deps = await buildDeps(store, run);
    after(async () => {
      await executeRun(deps, run.id);
    });
    return json({ run }, 202);
  } catch (error) {
    return fail(error);
  }
}
