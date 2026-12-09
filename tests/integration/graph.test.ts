import { describe, expect, it } from "vitest";
import { decideProposal } from "@/services/approval-service";
import { resumeRun } from "@/services/run-service";
import { runGraph } from "../helpers";

describe("hygiene graph", () => {
  it("dry-run produces findings, proposals, policy outcomes, and no HubSpot writes", async () => {
    const { finished, hubspot, store, deps } = await runGraph({ dryRun: true });
    expect(["waiting_approval", "completed"]).toContain(finished.status);
    const findings = await store.listFindings(finished.id);
    const proposals = await store.listProposals({ runId: finished.id });
    const spans = await store.listSpans(finished.traceId);
    const types = new Set(findings.map((finding) => finding.issueType));
    for (const issue of [
      "missing_required_field",
      "invalid_email_format",
      "invalid_phone_format",
      "duplicate_contact",
      "duplicate_company",
      "orphaned_contact",
      "stale_record",
      "inconsistent_lifecycle",
      "missing_owner",
      "formatting_inconsistency",
      "domain_mismatch",
      "conflicting_values",
    ]) {
      expect(types.has(issue as never), issue).toBe(true);
    }
    expect(proposals.some((proposal) => proposal.policyOutcome === "auto_execute")).toBe(true);
    expect(proposals.some((proposal) => proposal.policyOutcome === "needs_approval" || proposal.policyOutcome === "blocked")).toBe(true);
    expect(proposals.every((proposal) => proposal.policyVersion && proposal.policyReasons.length > 0)).toBe(true);
    expect(hubspot.writes).toEqual([]);
    expect(spans.some((span) => span.kind === "tool" && span.name.startsWith("hubspot_update"))).toBe(true);
    expect(JSON.stringify(spans)).not.toContain("pat-secret");
    expect(deps.dryRun).toBe(true);
  });

  it("approves a pending proposal once and ignores a duplicate decision", async () => {
    const { finished, store, deps, hubspot, checkpointer } = await runGraph({ dryRun: false });
    const pending = (await store.listProposals({ runId: finished.id, status: "pending_approval" })).find(
      (proposal) => proposal.actionType === "update_properties" || proposal.actionType === "associate" || proposal.actionType === "create_task",
    );
    expect(pending).toBeTruthy();
    const writesBefore = hubspot.writes.length;
    const first = await decideProposal(deps, {
      proposalId: pending!.id,
      decision: "approve",
      approver: "ada@example.com",
      channel: "dashboard",
      comment: "looks right",
    });
    const second = await decideProposal(deps, {
      proposalId: pending!.id,
      decision: "approve",
      approver: "ada@example.com",
      channel: "dashboard",
    });
    expect(first.ignored).toBe(false);
    expect(second.ignored).toBe(true);
    const results = await store.listActionResults(pending!.id);
    const applied = results.filter((result) => result.status === "executed" || result.status === "dry_run" || result.status === "skipped" || result.status === "failed");
    expect(applied.length).toBe(1);
    expect(hubspot.writes.length).toBeGreaterThanOrEqual(writesBefore);
    await resumeRun(
      deps,
      finished.id,
      [{ proposalId: pending!.id, decision: "approve", approver: "ada@example.com" }],
      { checkpointer },
    );
    expect(await store.listActionResults(pending!.id)).toHaveLength(1);
  });

  it("does not write when the record changed after the scan", async () => {
    const { finished, store, deps, hubspot } = await runGraph({ dryRun: false });
    const pending = (await store.listProposals({ runId: finished.id, status: "pending_approval" })).find(
      (proposal) => proposal.actionType === "update_properties" && proposal.changes.some((change) => !change.property.startsWith("__")),
    );
    expect(pending).toBeTruthy();
    const target = pending!.changes.find((change) => !change.property.startsWith("__"));
    hubspot.touch(target!.objectType, target!.objectId, { [target!.property]: "changed-after-scan" });
    const decision = await decideProposal(deps, {
      proposalId: pending!.id,
      decision: "approve",
      approver: "ada@example.com",
      channel: "dashboard",
    });
    expect(decision.proposal?.status).toBe("failed");
    expect(hubspot.writes.find((write) => write.op === "updateProperties" && JSON.stringify(write.input).includes(target!.objectId))).toBeUndefined();
  });
});
