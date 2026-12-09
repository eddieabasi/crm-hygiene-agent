import { auditNode, markDecisionOnSlack } from "@/agents/audit";
import { executeProposals } from "@/agents/action";
import type { AgentDeps } from "@/agents/deps";
import { renderEmail } from "@/emails/render-email";
import { newId } from "@/lib/ids";
import { evaluatePolicy, proposalTouchesProtected, calibrateConfidence } from "@/policy/engine";
import type { ApprovalChannel, PropertyChange, Proposal } from "@/types/domain";

export interface DecisionInput {
  proposalId: string;
  decision: "approve" | "reject";
  approver: string;
  channel: ApprovalChannel;
  comment?: string | null;
  editedChanges?: PropertyChange[] | null;
}

export async function decideProposal(deps: AgentDeps, input: DecisionInput): Promise<{ ignored: boolean; proposal: Proposal | null }> {
  const proposal = await deps.store.getProposal(input.proposalId);
  if (!proposal) return { ignored: true, proposal: null };
  if (proposal.status !== "pending_approval") return { ignored: true, proposal };

  await deps.tracer.span(
    {
      name: "approval.decision",
      kind: "approval",
      agent: "action",
      input: { proposalId: proposal.id, decision: input.decision, channel: input.channel, approver: input.approver },
    },
    async () => input,
  );

  await deps.store.insertApproval({
    id: newId(),
    proposalId: proposal.id,
    decision: input.decision,
    approver: input.approver,
    channel: input.channel,
    comment: input.comment ?? null,
    editedChanges: input.editedChanges ?? null,
    createdAt: new Date().toISOString(),
  });

  if (input.decision === "reject") {
    await deps.store.updateProposal(proposal.id, { status: "rejected" });
    await deps.store.insertAudit({
      id: newId(),
      runId: proposal.runId,
      proposalId: proposal.id,
      eventType: "proposal_rejected",
      actor: "user",
      payload: { approver: input.approver, channel: input.channel, comment: input.comment ?? "", objectLabel: proposal.objectIds.join(","), action: "reject", result: "rejected" },
      notionPageId: null,
      notionSyncStatus: "pending",
      createdAt: new Date().toISOString(),
    });
    const updated = await deps.store.getProposal(proposal.id);
    if (updated) await markDecisionOnSlack(deps, updated, "Rejected", input.approver);
    await finalizeRunIfReady(deps, proposal.runId);
    return { ignored: false, proposal: updated };
  }

  let next: Proposal = { ...proposal, status: "approved", updatedAt: new Date().toISOString() };
  if (input.editedChanges && input.editedChanges.length > 0) {
    const actionVersion = proposal.actionVersion + 1;
    const changes = input.editedChanges.map((change, index) => {
      const original = proposal.changes[index];
      return {
        ...change,
        before: original?.before ?? change.before,
        objectId: original?.objectId ?? change.objectId,
        objectType: original?.objectType ?? change.objectType,
        property: original?.property ?? change.property,
      };
    });
    const calibrated = calibrateConfidence({
      confidence: proposal.confidence,
      evidenceCount: proposal.evidenceIds.length,
      recordChanged: false,
      touchesProtected: proposalTouchesProtected(changes),
    });
    const policy = evaluatePolicy({
      actionType: proposal.actionType,
      issueType: proposal.issueType,
      severity: proposal.severity,
      risk: proposal.risk,
      confidence: calibrated.confidence,
      matchType: proposal.matchType,
      changes,
      recordChanged: false,
      settings: deps.settings,
      dryRun: deps.dryRun,
    });
    next = {
      ...next,
      changes,
      actionVersion,
      idempotencyKey: `${proposal.id}:v${actionVersion}`,
      confidence: calibrated.confidence,
      policyOutcome: policy.outcome,
      policyReasons: policy.reasons,
      policyVersion: policy.version,
      status: policy.outcome === "blocked" ? "skipped" : "approved",
    };
  }

  await deps.store.updateProposal(proposal.id, next);
  const stored = await deps.store.getProposal(proposal.id);
  if (stored?.status === "approved") await executeProposals(deps, [stored]);
  const after = (await deps.store.getProposal(proposal.id)) ?? stored;
  if (after) await markDecisionOnSlack(deps, after, "Approved", input.approver);
  if (deps.settings.emailRecipients.length > 0 && after) {
    const rendered = await renderEmail("decision", {
      branding: deps.settings.branding,
      proposal: after,
      decision: input.decision,
      approver: input.approver,
    });
    try {
      await deps.email.send({
        to: deps.settings.emailRecipients,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        fromName: deps.settings.branding.senderName,
      });
    } catch {
      // Decision is already durable in Postgres or the memory store.
    }
  }
  await finalizeRunIfReady(deps, proposal.runId);
  return { ignored: false, proposal: after };
}

export async function applyGraphDecisions(
  deps: AgentDeps,
  decisions: Array<{ proposalId: string; decision: "approve" | "reject"; approver: string; comment?: string }>,
): Promise<void> {
  for (const decision of decisions) {
    await decideProposal(deps, { ...decision, channel: "dashboard" });
  }
}

export async function finalizeRunIfReady(deps: AgentDeps, runId: string): Promise<void> {
  const pending = await deps.store.listProposals({ runId, status: "pending_approval" });
  const run = await deps.store.getRun(runId);
  if (!run) return;
  if (pending.length > 0) {
    await deps.store.updateRun(runId, { status: "waiting_approval" });
    return;
  }
  if (!run.workspace.auditComplete) await auditNode({ runId }, deps);
}

export async function expireApprovals(deps: AgentDeps): Promise<number> {
  const pending = await deps.store.listProposals({ status: "pending_approval" });
  const cutoff = Date.now() - deps.settings.approvalExpiryDays * 86_400_000;
  let expired = 0;
  for (const proposal of pending) {
    if (Date.parse(proposal.createdAt) > cutoff) continue;
    await deps.store.updateProposal(proposal.id, { status: "expired" });
    await deps.store.insertAudit({
      id: newId(),
      runId: proposal.runId,
      proposalId: proposal.id,
      eventType: "proposal_expired",
      actor: "system",
      payload: { objectLabel: proposal.objectIds.join(","), action: "expire", result: "expired" },
      notionPageId: null,
      notionSyncStatus: "pending",
      createdAt: new Date().toISOString(),
    });
    expired += 1;
    await finalizeRunIfReady(deps, proposal.runId);
  }
  return expired;
}
