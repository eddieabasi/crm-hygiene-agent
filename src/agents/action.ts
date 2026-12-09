import type { AgentDeps } from "@/agents/deps";
import { newId, stableId } from "@/lib/ids";
import { invokeTool } from "@/tools/invoke";
import type { ActionResult, Proposal, PropertyChange } from "@/types/domain";

function emptyResult(proposal: Proposal, status: ActionResult["status"], error: string | null): ActionResult {
  return {
    id: stableId("act", proposal.idempotencyKey, status),
    proposalId: proposal.id,
    idempotencyKey: proposal.idempotencyKey,
    status,
    before: {},
    after: {},
    hubspotRequestId: null,
    error,
    executedAt: new Date().toISOString(),
  };
}

function snapshotOf(proposal: Proposal): Record<string, Record<string, string | null>> {
  const snapshot: Record<string, Record<string, string | null>> = {};
  for (const change of proposal.changes) {
    snapshot[change.objectId] ??= {};
    snapshot[change.objectId]![change.property] = change.before;
  }
  return snapshot;
}

async function conflictReason(deps: AgentDeps, proposal: Proposal): Promise<string | null> {
  const seen = new Set<string>();
  for (const change of proposal.changes) {
    if (change.property.startsWith("__")) continue;
    const key = `${change.objectType}:${change.objectId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const record = await deps.hubspot.getRecord(change.objectType, change.objectId);
    if (!record) return `Record ${change.objectId} no longer exists.`;
    const expected = proposal.expectedModifiedAt[change.objectId] ?? null;
    if (expected && record.updatedAt && expected !== record.updatedAt) {
      return `Record ${change.objectId} changed since the scan.`;
    }
  }
  for (const change of proposal.changes) {
    if (change.property.startsWith("__") || change.property === "associatedcompanyid") continue;
    const record = await deps.hubspot.getRecord(change.objectType, change.objectId);
    const current = record?.properties[change.property] ?? null;
    if ((change.before ?? "") !== (current ?? "")) {
      return `Property ${change.property} on ${change.objectId} changed since the scan.`;
    }
  }
  return null;
}

async function perform(deps: AgentDeps, proposal: Proposal): Promise<{ hubspotRequestId: string | null; before: Record<string, unknown>; after: Record<string, unknown> }> {
  const dryRun = deps.dryRun;
  const allowWrites = !dryRun;
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  let hubspotRequestId: string | null = null;

  if (proposal.actionType === "flag" || proposal.actionType === "none") {
    return { hubspotRequestId: null, before, after };
  }

  const propertyChanges = proposal.changes.filter(
    (change) => !change.property.startsWith("__") && change.property !== "associatedcompanyid",
  );
  const grouped = new Map<string, PropertyChange[]>();
  for (const change of propertyChanges) {
    const key = `${change.objectType}:${change.objectId}`;
    grouped.set(key, [...(grouped.get(key) ?? []), change]);
  }
  for (const [key, changes] of grouped) {
    const [objectType, objectId] = key.split(":");
    const properties = Object.fromEntries(changes.map((change) => [change.property, change.after]));
    const expectedBefore = Object.fromEntries(changes.map((change) => [change.property, change.before]));
    const tool = objectType === "company" ? "hubspot_update_company" : "hubspot_update_contact";
    const result = await invokeTool<{ status: string; hubspotRequestId: string | null; before: Record<string, string | null>; after: Record<string, string | null> }>(
      deps,
      tool,
      {
        companyId: objectId,
        contactId: objectId,
        properties,
        expectedBefore,
        idempotencyKey: proposal.idempotencyKey,
        proposalId: proposal.id,
      },
      { agent: "action", allowWrites, dryRun },
    );
    Object.assign(before, result.before ?? expectedBefore);
    Object.assign(after, result.after ?? properties);
    hubspotRequestId = result.hubspotRequestId ?? hubspotRequestId;
  }

  const association = proposal.changes.find((change) => change.property === "associatedcompanyid");
  if (association?.after) {
    const result = await invokeTool<{ hubspotRequestId: string | null }>(
      deps,
      "hubspot_associate",
      {
        contactId: association.objectId,
        companyId: association.after,
        idempotencyKey: proposal.idempotencyKey,
        proposalId: proposal.id,
      },
      { agent: "action", allowWrites, dryRun },
    );
    after.associatedcompanyid = association.after;
    hubspotRequestId = result.hubspotRequestId ?? hubspotRequestId;
  }

  const task = proposal.changes.find((change) => change.property === "__task_subject");
  if (task?.after) {
    const result = await invokeTool<{ hubspotRequestId: string | null }>(
      deps,
      "hubspot_create_task",
      {
        subject: task.after,
        body: proposal.reasoningSummary,
        objectType: task.objectType,
        objectId: task.objectId,
        idempotencyKey: proposal.idempotencyKey,
        proposalId: proposal.id,
      },
      { agent: "action", allowWrites, dryRun },
    );
    after.task = task.after;
    hubspotRequestId = result.hubspotRequestId ?? hubspotRequestId;
  }

  const merge = proposal.changes.find((change) => change.property === "__merge_into");
  if (merge?.after) {
    const result = await invokeTool<{ hubspotRequestId: string | null; error?: string; status?: string }>(
      deps,
      "hubspot_merge",
      {
        objectType: merge.objectType,
        primaryId: merge.after,
        mergeId: merge.objectId,
        idempotencyKey: proposal.idempotencyKey,
        proposalId: proposal.id,
      },
      { agent: "action", allowWrites, dryRun },
    );
    if (result.status === "failed") throw new Error(result.error ?? "merge failed");
    after.mergeInto = merge.after;
    hubspotRequestId = result.hubspotRequestId ?? hubspotRequestId;
  }

  return { hubspotRequestId, before, after };
}

export async function executeProposals(deps: AgentDeps, proposals: Proposal[]): Promise<ActionResult[]> {
  const results: ActionResult[] = [];
  for (const proposal of proposals) {
    const result = await deps.tracer.span(
      {
        name: `action.${proposal.actionType}`,
        kind: "agent",
        agent: "action",
        input: { proposalId: proposal.id, idempotencyKey: proposal.idempotencyKey },
      },
      async () => {
        const existing = await deps.store.getActionResultByKey(proposal.idempotencyKey);
        if (existing && existing.status !== "failed") return existing;
        const run = await deps.store.getRun(proposal.runId);
        if (run?.status === "cancelled") {
          const skipped = emptyResult(proposal, "skipped", "run_cancelled");
          await deps.store.insertActionResult(skipped);
          await deps.store.updateProposal(proposal.id, { status: "skipped" });
          return skipped;
        }
        const writes = proposal.actionType !== "flag" && proposal.actionType !== "none";
        if (deps.settings.killSwitch && writes) {
          const skipped = emptyResult(proposal, "skipped", "kill_switch");
          await deps.store.insertActionResult(skipped);
          await deps.store.updateProposal(proposal.id, { status: "skipped" });
          return skipped;
        }
        if (writes) {
          const conflict = await conflictReason(deps, proposal);
          if (conflict) {
            const failed = emptyResult(proposal, "failed", conflict);
            await deps.store.insertActionResult(failed);
            await deps.store.updateProposal(proposal.id, { status: "failed" });
            return failed;
          }
        }
        const rollbackSnapshot = snapshotOf(proposal);
        const effectiveDry = (deps.dryRun || Boolean(run?.dryRun)) && writes;
        if (effectiveDry) {
          const performed = await perform(deps, proposal);
          const dry = emptyResult(proposal, "dry_run", null);
          dry.before = { ...rollbackSnapshot, ...performed.before };
          dry.after = { ...Object.fromEntries(proposal.changes.map((change) => [change.property, change.after])), ...performed.after };
          await deps.store.insertActionResult(dry);
          await deps.store.updateProposal(proposal.id, { status: "dry_run", rollbackSnapshot });
          return dry;
        }
        try {
          const performed = await perform({ ...deps, dryRun: false }, proposal);
          const executed = emptyResult(proposal, "executed", null);
          executed.before = performed.before;
          executed.after = performed.after;
          executed.hubspotRequestId = performed.hubspotRequestId;
          executed.id = newId();
          await deps.store.insertActionResult(executed);
          await deps.store.updateProposal(proposal.id, { status: "executed", rollbackSnapshot });
          return executed;
        } catch (error) {
          const failed = emptyResult(proposal, "failed", error instanceof Error ? error.message : "action failed");
          await deps.store.insertActionResult(failed);
          await deps.store.updateProposal(proposal.id, { status: "failed", rollbackSnapshot });
          return failed;
        }
      },
    );
    results.push(result);
  }
  return results;
}

export async function actionNode(state: { runId: string }, deps: AgentDeps): Promise<Record<string, never>> {
  const proposals = await deps.store.listProposals({ runId: state.runId });
  const ready = proposals.filter((proposal) => proposal.status === "auto_approved" || proposal.status === "approved");
  await executeProposals(deps, ready);
  return {};
}
