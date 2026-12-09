import { z } from "zod";
import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";
import { fail, json } from "@/lib/http";
import { PROPOSAL_STATUSES } from "@/types/domain";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireUser();
    const status = new URL(request.url).searchParams.get("status");
    const parsed = z.enum(PROPOSAL_STATUSES).optional().parse(status ?? undefined);
    const proposals = await (await getStore()).listProposals(parsed ? { status: parsed } : {});
    return json({ proposals });
  } catch (error) {
    return fail(error);
  }
}
