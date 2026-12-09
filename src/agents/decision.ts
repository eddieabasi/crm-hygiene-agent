import { z } from "zod";
import type { AgentDeps } from "@/agents/deps";
import { buildCandidate } from "@/agents/candidates";
import { dataMessage, DECISION_PROMPT } from "@/agents/prompts";
import { stableId } from "@/lib/ids";
import { calibrateConfidence, evaluatePolicy, proposalTouchesProtected } from "@/policy/engine";
import type { ActionResult, PolicyOutcome, Proposal, ProposalStatus } from "@/types/domain";

const decisionSchema = z.object({
  items: z.array(
    z.object({
      findingId: z.string(),
      accept: z.boolean(),
      confidence: z.number().min(0).max(1),
      reasoningSummary: z.string().min(1),
      evidenceIds: z.array(z.string()),
    }),
  ),
});

function statusFor(outcome: PolicyOutcome): ProposalStatus {
  if (outcome === "auto_execute") return "auto_approved";
  if (outcome === "needs_approval") return "pending_approval";
  return "skipped";
}

export async function decisionNode(state: { runId: string }, deps: AgentDeps): Promise<Record<string, never>> {
  return deps.tracer.span({ name: "decision", kind: "agent", agent: "decision", input: { runId: state.runId } }, async () => {
    const run = await deps.store.getRun(state.runId);
    if (!run) throw new Error(`Run ${state.runId} not found`);
    const findings = await deps.store.listFindings(run.id);
    const evidence = await deps.store.listEvidence(run.id);
    const candidates = findings
      .filter((finding) => finding.status !== "error")
      .map((finding) => ({
        finding,
        candidate: buildCandidate(
          finding,
          evidence.filter((item) => item.findingId === finding.id),
        ),
      }));

    let modelItems: z.infer<typeof decisionSchema>["items"] | null = null;
    let modelError: string | null = null;
    const request = () =>
      deps.llm.completeStructured({
        system: DECISION_PROMPT.system,
        promptVersion: DECISION_PROMPT.version,
        schema: decisionSchema,
        schemaName: "DecisionBatch",
        user: dataMessage("decision", {
          candidates: candidates.map(({ finding, candidate }) => ({
            findingId: finding.id,
            issueType: finding.issueType,
            objectIds: finding.objectIds,
            actionType: candidate.actionType,
            changes: candidate.changes,
            confidence: candidate.confidence,
            evidenceIds: candidate.evidenceIds,
            detected: finding.detected,
          })),
        }),
      });

    try {
      const first = await deps.tracer.span(
        {
          name: "decision.propose",
          kind: "llm",
          agent: "decision",
          metadata: { provider: deps.llm.id, model: deps.llm.model, promptVersion: DECISION_PROMPT.version },
        },
        request,
      );
      modelItems = first.data.items;
    } catch (error) {
      modelError = error instanceof Error ? error.message : "validation failed";
      try {
        const second = await deps.tracer.span(
          {
            name: "decision.propose.retry",
            kind: "llm",
            agent: "decision",
            input: { validationError: modelError },
            metadata: { provider: deps.llm.id, model: deps.llm.model, promptVersion: DECISION_PROMPT.version, retry: 1 },
          },
          () =>
            deps.llm.completeStructured({
              system: DECISION_PROMPT.system,
              promptVersion: DECISION_PROMPT.version,
              schema: decisionSchema,
              schemaName: "DecisionBatch",
              user: dataMessage("decision-retry", {
                validationError: modelError,
                candidates: candidates.map(({ candidate }) => candidate),
              }),
            }),
        );
        modelItems = second.data.items;
        modelError = null;
      } catch (retryError) {
        modelError = retryError instanceof Error ? retryError.message : "validation failed";
      }
    }

    const now = new Date().toISOString();
    const proposals: Proposal[] = [];
    const skippedResults: ActionResult[] = [];
    for (const { finding, candidate } of candidates) {
      const model = modelItems?.find((item) => item.findingId === finding.id);
      const knownEvidence = new Set(candidate.evidenceIds);
      const cited = (model?.evidenceIds ?? candidate.evidenceIds).filter((id) => knownEvidence.has(id));
      const accept = model ? model.accept : true;
      const actionType = accept ? candidate.actionType : "none";
      const changes = accept ? candidate.changes : [];
      let confidence = model?.confidence ?? candidate.confidence;
      let reasoning = model?.reasoningSummary ?? candidate.reasoningSummary;
      if (!model || cited.length === 0) {
        reasoning = candidate.reasoningSummary;
        confidence = Math.min(confidence, 0.49);
        reasoning = `${reasoning} Model output was rejected or cited unknown evidence, so this candidate is held for review.`;
      }
      if (modelError && !model) {
        finding.status = "error";
        finding.detected = { ...finding.detected, decisionError: modelError };
      } else {
        finding.status = "decided";
      }
      const calibrated = calibrateConfidence({
        confidence,
        evidenceCount: cited.length,
        recordChanged: false,
        touchesProtected: proposalTouchesProtected(changes),
      });
      const policy = evaluatePolicy({
        actionType,
        issueType: finding.issueType,
        severity: candidate.severity,
        risk: candidate.risk,
        confidence: calibrated.confidence,
        matchType: candidate.matchType,
        changes,
        recordChanged: false,
        settings: deps.settings,
        dryRun: deps.dryRun || run.dryRun,
      });
      await deps.tracer.span(
        {
          name: `policy.${finding.issueType}`,
          kind: "policy",
          agent: "decision",
          input: { findingId: finding.id, actionType, confidence: calibrated.confidence },
          metadata: { policyVersion: policy.version },
        },
        async () => policy,
      );
      const proposalId = stableId("prop", run.id, finding.id, actionType);
      const actionVersion = 1;
      const proposal: Proposal = {
        id: proposalId,
        runId: run.id,
        findingId: finding.id,
        issueType: finding.issueType,
        objectType: finding.objectType,
        objectIds: finding.objectIds,
        actionType,
        changes,
        confidence: calibrated.confidence,
        severity: candidate.severity,
        risk: candidate.risk,
        reasoningSummary: [reasoning, ...calibrated.notes].join(" "),
        evidenceIds: cited.length > 0 ? cited : candidate.evidenceIds,
        policyOutcome: policy.outcome,
        policyReasons: policy.reasons,
        policyVersion: policy.version,
        status: statusFor(policy.outcome),
        idempotencyKey: `${proposalId}:v${actionVersion}`,
        actionVersion,
        rollbackSnapshot: null,
        notionPageId: null,
        matchType: candidate.matchType,
        expectedModifiedAt: (finding.detected.expectedModifiedAt as Record<string, string | null>) ?? {},
        createdAt: now,
        updatedAt: now,
      };
      proposals.push(proposal);
      if (proposal.status === "skipped") {
        skippedResults.push({
          id: stableId("act", proposal.idempotencyKey),
          proposalId: proposal.id,
          idempotencyKey: proposal.idempotencyKey,
          status: "skipped",
          before: {},
          after: {},
          hubspotRequestId: null,
          error: policy.outcome,
          executedAt: now,
        });
      }
    }

    await deps.store.upsertFindings(findings);
    await deps.store.upsertProposals(proposals);
    for (const result of skippedResults) {
      const existing = await deps.store.getActionResultByKey(result.idempotencyKey);
      if (!existing) await deps.store.insertActionResult(result);
    }
    run.workspace.decisionComplete = true;
    await deps.store.updateRun(run.id, { workspace: run.workspace });
    return {};
  });
}
