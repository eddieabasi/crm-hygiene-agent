import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ proposalId: string }> }) {
  try {
    await requireUser();
    const { proposalId } = await context.params;
    const store = await getStore();
    const proposal = await store.getProposal(proposalId);
    if (!proposal) throw new AppError(404, "not_found", "Proposal not found");
    const [evidence, approvals, results] = await Promise.all([
      store.listEvidenceForFinding(proposal.findingId),
      store.listApprovals(proposal.id),
      store.listActionResults(proposal.id),
    ]);
    return json({ proposal, evidence, approvals, results });
  } catch (error) {
    return fail(error);
  }
}
