import { z } from "zod";
import { buildDeps } from "@/services/container";
import { decideProposal } from "@/services/approval-service";
import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, fail, json, readJson } from "@/lib/http";

const bodySchema = z.object({
  decision: z.enum(["approve", "reject"]),
  comment: z.string().max(2000).optional(),
  editedChanges: z.array(z.object({
    objectType: z.enum(["contact", "company"]),
    objectId: z.string(),
    property: z.string(),
    before: z.string().nullable(),
    after: z.string().nullable(),
  })).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ proposalId: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { proposalId } = await context.params;
    const body = await readJson(request, bodySchema);
    const store = await getStore();
    const proposal = await store.getProposal(proposalId);
    if (!proposal) throw new AppError(404, "not_found", "Proposal not found");
    const run = await store.getRun(proposal.runId);
    const deps = await buildDeps(store, run ?? undefined);
    const result = await decideProposal(deps, {
      proposalId,
      decision: body.decision,
      approver: user.email,
      channel: "dashboard",
      comment: body.comment,
      editedChanges: body.editedChanges,
    });
    return json(result);
  } catch (error) {
    return fail(error);
  }
}
