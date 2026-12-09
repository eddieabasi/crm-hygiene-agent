import type { AgentDeps } from "@/agents/deps";
import { approvalBlocks, decidedBlocks, diffText, summaryBlocks } from "@/integrations/slack/blocks";
import { newId } from "@/lib/ids";
import type { AuditLogEntry, Proposal, RunSummary } from "@/types/domain";
import { renderEmail } from "@/emails/render-email";

export async function buildSummary(deps: AgentDeps, runId: string): Promise<RunSummary> {
  const findings = await deps.store.listFindings(runId);
  const proposals = await deps.store.listProposals({ runId });
  const run = await deps.store.getRun(runId);
  const byIssueType: Record<string, number> = {};
  for (const finding of findings) byIssueType[finding.issueType] = (byIssueType[finding.issueType] ?? 0) + 1;
  const count = (status: Proposal["status"]) => proposals.filter((proposal) => proposal.status === status).length;
  return {
    findings: findings.length,
    byIssueType,
    proposals: proposals.length,
    autoExecuted: count("executed") + count("dry_run"),
    awaitingApproval: count("pending_approval"),
    approved: count("approved"),
    rejected: count("rejected"),
    expired: count("expired"),
    failed: count("failed"),
    dryRun: count("dry_run"),
    skipped: count("skipped"),
    blocked: proposals.filter((proposal) => proposal.policyOutcome === "blocked").length,
    scanSummary: run?.workspace.scanSummary ?? null,
  };
}

async function auditRow(deps: AgentDeps, row: Omit<AuditLogEntry, "id" | "createdAt" | "notionPageId" | "notionSyncStatus"> & { notionSyncStatus?: AuditLogEntry["notionSyncStatus"] }): Promise<AuditLogEntry> {
  const entry: AuditLogEntry = {
    id: newId(),
    createdAt: new Date().toISOString(),
    notionPageId: null,
    notionSyncStatus: row.notionSyncStatus ?? "pending",
    ...row,
  };
  await deps.store.insertAudit(entry);
  return entry;
}

export async function syncNotionEntry(deps: AgentDeps, entry: AuditLogEntry, traceUrl: string): Promise<void> {
  try {
    const page = await deps.notion.createAuditEntry({
      title: entry.eventType,
      runId: entry.runId,
      event: entry.eventType,
      actor: entry.actor,
      objectLabel: String(entry.payload.objectLabel ?? ""),
      action: String(entry.payload.action ?? entry.eventType),
      result: String(entry.payload.result ?? ""),
      timestamp: entry.createdAt,
      traceUrl,
    });
    await deps.store.updateAudit(entry.id, { notionPageId: page.pageId, notionSyncStatus: "synced" });
    await deps.store.insertNotification({
      id: newId(),
      runId: entry.runId,
      proposalId: entry.proposalId,
      channel: "notion",
      type: entry.eventType,
      status: "sent",
      providerId: page.pageId,
      error: null,
      payload: { url: page.url },
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    await deps.store.updateAudit(entry.id, { notionSyncStatus: "pending" });
    await deps.store.insertNotification({
      id: newId(),
      runId: entry.runId,
      proposalId: entry.proposalId,
      channel: "notion",
      type: entry.eventType,
      status: "failed",
      providerId: null,
      error: error instanceof Error ? error.message : "notion failed",
      payload: {},
      createdAt: new Date().toISOString(),
    });
  }
}

export async function notifyNode(state: { runId: string }, deps: AgentDeps): Promise<Record<string, never>> {
  return deps.tracer.span({ name: "notify", kind: "notification", agent: "audit", input: { runId: state.runId } }, async () => {
    const run = await deps.store.getRun(state.runId);
    if (!run) throw new Error(`Run ${state.runId} not found`);
    const pending = (await deps.store.listProposals({ runId: run.id })).filter((proposal) => proposal.status === "pending_approval");
    for (const proposal of pending) {
      await publishProposal(deps, run.id, proposal);
    }
    run.workspace.notified = true;
    await deps.store.updateRun(run.id, { workspace: run.workspace, status: "running" });
    return {};
  });
}

export async function publishProposal(deps: AgentDeps, runId: string, proposal: Proposal): Promise<void> {
  const traceUrl = `${deps.appBaseUrl}/runs/${runId}/trace`;
  const dashboardUrl = `${deps.appBaseUrl}/approvals/${proposal.id}`;
  const evidence = await deps.store.listEvidenceForFinding(proposal.findingId);
  const entry = await auditRow(deps, {
    runId,
    proposalId: proposal.id,
    eventType: "proposal_created",
    actor: "agent",
    payload: {
      objectLabel: `${proposal.objectType}:${proposal.objectIds.join(",")}`,
      action: proposal.actionType,
      result: proposal.policyOutcome ?? "",
      reasoning: proposal.reasoningSummary,
    },
  });
  await deps.tracer.span({ name: "notion.proposal", kind: "notification", agent: "audit" }, async () => {
    try {
      const page = await deps.notion.upsertProposal({
        proposalId: proposal.id,
        title: `${proposal.issueType} ${proposal.objectIds[0] ?? ""}`,
        issueType: proposal.issueType,
        objectLabel: proposal.objectIds.join(", "),
        diff: diffText(proposal),
        confidence: proposal.confidence,
        severity: proposal.severity,
        routing: proposal.policyOutcome ?? "needs_approval",
        status: proposal.status,
        approver: "",
        reasoning: proposal.reasoningSummary,
        traceUrl,
        existingPageId: proposal.notionPageId,
      });
      await deps.store.updateProposal(proposal.id, { notionPageId: page.pageId });
      await deps.store.updateAudit(entry.id, { notionPageId: page.pageId, notionSyncStatus: "synced" });
      for (const item of evidence.slice(0, 8)) {
        await deps.notion.attachEvidence({
          evidenceId: item.id,
          findingId: item.findingId,
          source: item.source,
          field: item.field,
          value: JSON.stringify(item.value).slice(0, 1800),
          observedAt: item.observedAt,
          proposalId: proposal.id,
        });
      }
    } catch (error) {
      await deps.store.updateAudit(entry.id, { notionSyncStatus: "pending" });
      await deps.store.insertNotification({
        id: newId(),
        runId,
        proposalId: proposal.id,
        channel: "notion",
        type: "proposal",
        status: "failed",
        providerId: null,
        error: error instanceof Error ? error.message : "notion failed",
        payload: {},
        createdAt: new Date().toISOString(),
      });
    }
  });

  const channel = deps.settings.slackChannelId;
  if (channel) {
    try {
      const posted = await deps.slack.postMessage({
        channel,
        text: `Approval needed for ${proposal.issueType}`,
        blocks: approvalBlocks(proposal, dashboardUrl),
      });
      await deps.store.insertNotification({
        id: newId(),
        runId,
        proposalId: proposal.id,
        channel: "slack",
        type: "approval_request",
        status: "sent",
        providerId: `${posted.channel}:${posted.ts}`,
        error: null,
        payload: {},
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      await deps.store.insertNotification({
        id: newId(),
        runId,
        proposalId: proposal.id,
        channel: "slack",
        type: "approval_request",
        status: "failed",
        providerId: null,
        error: error instanceof Error ? error.message : "slack failed",
        payload: {},
        createdAt: new Date().toISOString(),
      });
    }
  }

  if (deps.settings.emailRecipients.length > 0) {
    const rendered = await renderEmail("approval_request", {
      branding: deps.settings.branding,
      proposal,
      dashboardUrl,
    });
    try {
      const sent = await deps.email.send({
        to: deps.settings.emailRecipients,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        replyTo: deps.settings.branding.replyTo || undefined,
        fromName: deps.settings.branding.senderName,
      });
      await deps.store.insertNotification({
        id: newId(),
        runId,
        proposalId: proposal.id,
        channel: "email",
        type: "approval_request",
        status: "sent",
        providerId: sent.id,
        error: null,
        payload: {},
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      await deps.store.insertNotification({
        id: newId(),
        runId,
        proposalId: proposal.id,
        channel: "email",
        type: "approval_request",
        status: "failed",
        providerId: null,
        error: error instanceof Error ? error.message : "email failed",
        payload: {},
        createdAt: new Date().toISOString(),
      });
    }
  }
}

export async function auditNode(state: { runId: string }, deps: AgentDeps): Promise<Record<string, never>> {
  return deps.tracer.span({ name: "audit", kind: "audit", agent: "audit", input: { runId: state.runId } }, async () => {
    const run = await deps.store.getRun(state.runId);
    if (!run || run.workspace.auditComplete) return {};
    const summary = await buildSummary(deps, run.id);
    const traceUrl = `${deps.appBaseUrl}/runs/${run.id}/trace`;
    const entry = await auditRow(deps, {
      runId: run.id,
      proposalId: null,
      eventType: "run_summary",
      actor: "agent",
      payload: { ...summary, objectLabel: run.id, action: "summarize", result: run.status },
    });
    await syncNotionEntry(deps, entry, traceUrl);
    const text = `Hygiene run ${run.id}: ${summary.findings} findings, ${summary.dryRun} dry-run, ${summary.awaitingApproval} awaiting approval, ${summary.failed} failed.`;
    if (deps.settings.slackChannelId) {
      try {
        const posted = await deps.slack.postMessage({
          channel: deps.settings.slackChannelId,
          text,
          blocks: summaryBlocks(text),
        });
        await deps.store.insertNotification({
          id: newId(),
          runId: run.id,
          proposalId: null,
          channel: "slack",
          type: "run_summary",
          status: "sent",
          providerId: `${posted.channel}:${posted.ts}`,
          error: null,
          payload: {},
          createdAt: new Date().toISOString(),
        });
      } catch {
        // Notification failure must not lose the audit row.
      }
    }
    if (deps.settings.emailRecipients.length > 0) {
      const rendered = await renderEmail("run_summary", { branding: deps.settings.branding, summary, runId: run.id, traceUrl });
      try {
        await deps.email.send({
          to: deps.settings.emailRecipients,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          fromName: deps.settings.branding.senderName,
          replyTo: deps.settings.branding.replyTo || undefined,
        });
      } catch {
        // Same as Slack: keep the DB audit.
      }
    }
    run.workspace.auditComplete = true;
    const pending = summary.awaitingApproval > 0;
    await deps.store.updateRun(run.id, {
      workspace: run.workspace,
      summary,
      status: pending ? "waiting_approval" : run.error ? "failed" : "completed",
      finishedAt: pending ? null : new Date().toISOString(),
    });
    return {};
  });
}

export async function markDecisionOnSlack(deps: AgentDeps, proposal: Proposal, decision: string, approver: string): Promise<void> {
  const notes = await deps.store.listNotifications({ proposalId: proposal.id });
  const slack = notes.find((item) => item.channel === "slack" && item.providerId);
  if (!slack?.providerId || !deps.settings.slackChannelId) return;
  const [channel, ts] = slack.providerId.split(":");
  if (!channel || !ts) return;
  await deps.slack.updateMessage({
    channel,
    ts,
    text: `${decision} by ${approver}`,
    blocks: decidedBlocks(proposal, decision, approver),
  });
}
