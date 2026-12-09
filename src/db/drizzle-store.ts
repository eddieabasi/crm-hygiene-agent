import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";
import type { CrmStore, ProposalFilter } from "@/db/store";
import type {
  ActionResult,
  Approval,
  AuditLogEntry,
  Evidence,
  Finding,
  NotificationRecord,
  Proposal,
  Run,
  RunScope,
  RunSummary,
  RunWorkspace,
  TraceSpan,
} from "@/types/domain";

type Database = PostgresJsDatabase<typeof schema>;

function asRecord<T>(value: unknown): T {
  return value as T;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "23505";
}

export function createDrizzleStore(db: Database): CrmStore {
  return {
    async createRun(run) {
      await db.insert(schema.runs).values(toRunRow(run));
    },
    async updateRun(id, patch) {
      await db.update(schema.runs).set(toRunPatch(patch)).where(eq(schema.runs.id, id));
    },
    async getRun(id) {
      const [row] = await db.select().from(schema.runs).where(eq(schema.runs.id, id)).limit(1);
      return row ? fromRun(row) : null;
    },
    async listRuns(limit = 50) {
      const rows = await db.select().from(schema.runs).orderBy(desc(schema.runs.startedAt)).limit(limit);
      return rows.map(fromRun);
    },
    async upsertFindings(rows) {
      for (const row of rows) {
        await db.insert(schema.findings).values(toFinding(row)).onConflictDoUpdate({ target: schema.findings.id, set: toFinding(row) });
      }
    },
    async listFindings(runId) {
      const rows = await db.select().from(schema.findings).where(eq(schema.findings.runId, runId));
      return rows.map(fromFinding);
    },
    async upsertEvidence(rows) {
      for (const row of rows) {
        await db.insert(schema.evidence).values(toEvidence(row)).onConflictDoUpdate({ target: schema.evidence.id, set: toEvidence(row) });
      }
    },
    async listEvidence(runId) {
      const rows = await db.select().from(schema.evidence).where(eq(schema.evidence.runId, runId));
      return rows.map(fromEvidence);
    },
    async listEvidenceForFinding(findingId) {
      const rows = await db.select().from(schema.evidence).where(eq(schema.evidence.findingId, findingId));
      return rows.map(fromEvidence);
    },
    async upsertProposals(rows) {
      for (const row of rows) {
        await db.insert(schema.proposals).values(toProposal(row)).onConflictDoUpdate({ target: schema.proposals.id, set: toProposal(row) });
      }
    },
    async updateProposal(id, patch) {
      await db.update(schema.proposals).set({ ...toProposalPatch(patch), updatedAt: new Date().toISOString() }).where(eq(schema.proposals.id, id));
    },
    async getProposal(id) {
      const [row] = await db.select().from(schema.proposals).where(eq(schema.proposals.id, id)).limit(1);
      return row ? fromProposal(row) : null;
    },
    async listProposals(filter: ProposalFilter = {}) {
      const clauses: SQL[] = [];
      if (filter.runId) clauses.push(eq(schema.proposals.runId, filter.runId));
      if (filter.status) {
        const statuses = Array.isArray(filter.status) ? filter.status : [filter.status];
        clauses.push(inArray(schema.proposals.status, statuses));
      }
      const rows = clauses.length
        ? await db.select().from(schema.proposals).where(and(...clauses))
        : await db.select().from(schema.proposals);
      return rows.map(fromProposal);
    },
    async insertApproval(row) {
      await db.insert(schema.approvals).values(toApproval(row));
    },
    async listApprovals(proposalId) {
      const rows = await db.select().from(schema.approvals).where(eq(schema.approvals.proposalId, proposalId));
      return rows.map(fromApproval);
    },
    async insertActionResult(row) {
      try {
        await db.insert(schema.actionResults).values(toAction(row));
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    },
    async listActionResults(proposalId) {
      const rows = proposalId
        ? await db.select().from(schema.actionResults).where(eq(schema.actionResults.proposalId, proposalId))
        : await db.select().from(schema.actionResults);
      return rows.map(fromAction);
    },
    async getActionResultByKey(idempotencyKey) {
      const [row] = await db.select().from(schema.actionResults).where(eq(schema.actionResults.idempotencyKey, idempotencyKey)).limit(1);
      return row ? fromAction(row) : null;
    },
    async insertSpan(span) {
      await db.insert(schema.traceSpans).values(toSpan(span));
    },
    async updateSpan(id, patch) {
      await db.update(schema.traceSpans).set(toSpanPatch(patch)).where(eq(schema.traceSpans.id, id));
    },
    async listSpans(traceId) {
      const rows = await db.select().from(schema.traceSpans).where(eq(schema.traceSpans.traceId, traceId)).orderBy(schema.traceSpans.startedAt);
      return rows.map(fromSpan);
    },
    async insertAudit(row) {
      await db.insert(schema.auditLog).values(toAudit(row));
    },
    async updateAudit(id, patch) {
      await db.update(schema.auditLog).set(toAuditPatch(patch)).where(eq(schema.auditLog.id, id));
    },
    async listAudit(filter = {}) {
      const clauses: SQL[] = [];
      if (filter.runId) clauses.push(eq(schema.auditLog.runId, filter.runId));
      if (filter.notionSyncStatus) clauses.push(eq(schema.auditLog.notionSyncStatus, filter.notionSyncStatus));
      const rows = clauses.length
        ? await db.select().from(schema.auditLog).where(and(...clauses))
        : await db.select().from(schema.auditLog);
      return rows.map(fromAudit);
    },
    async insertNotification(row) {
      await db.insert(schema.notifications).values(toNotification(row));
    },
    async listNotifications(filter = {}) {
      const clauses: SQL[] = [];
      if (filter.runId) clauses.push(eq(schema.notifications.runId, filter.runId));
      if (filter.proposalId) clauses.push(eq(schema.notifications.proposalId, filter.proposalId));
      const rows = clauses.length
        ? await db.select().from(schema.notifications).where(and(...clauses))
        : await db.select().from(schema.notifications);
      return rows.map(fromNotification);
    },
    async getSetting(key) {
      const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
      return row ? row.value : null;
    },
    async setSetting(key, value) {
      await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
    },
    async listSettings() {
      const rows = await db.select().from(schema.settings);
      return Object.fromEntries(rows.map((row) => [row.key, row.value]));
    },
    async insertWebhookEvent(row) {
      try {
        await db.insert(schema.webhookEvents).values(row);
        return true;
      } catch (error) {
        if (isUniqueViolation(error)) return false;
        throw error;
      }
    },
    async hasWebhookEvent(source, externalId) {
      const [row] = await db
        .select()
        .from(schema.webhookEvents)
        .where(and(eq(schema.webhookEvents.source, source), eq(schema.webhookEvents.externalId, externalId)))
        .limit(1);
      return Boolean(row);
    },
  };
}

function toRunRow(run: Run) {
  return {
    id: run.id,
    trigger: run.trigger,
    status: run.status,
    dryRun: run.dryRun,
    startedBy: run.startedBy,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    summary: run.summary,
    error: run.error,
    traceId: run.traceId,
    scope: run.scope,
    threadId: run.threadId,
    workspace: run.workspace,
  };
}

function toRunPatch(patch: Partial<Run>) {
  const row: Record<string, unknown> = {};
  if (patch.trigger) row.trigger = patch.trigger;
  if (patch.status) row.status = patch.status;
  if (patch.dryRun !== undefined) row.dryRun = patch.dryRun;
  if (patch.startedBy !== undefined) row.startedBy = patch.startedBy;
  if (patch.startedAt) row.startedAt = patch.startedAt;
  if (patch.finishedAt !== undefined) row.finishedAt = patch.finishedAt;
  if (patch.summary !== undefined) row.summary = patch.summary;
  if (patch.error !== undefined) row.error = patch.error;
  if (patch.traceId) row.traceId = patch.traceId;
  if (patch.scope) row.scope = patch.scope;
  if (patch.threadId) row.threadId = patch.threadId;
  if (patch.workspace) row.workspace = patch.workspace;
  return row;
}

function fromRun(row: typeof schema.runs.$inferSelect): Run {
  return {
    id: row.id,
    trigger: row.trigger as Run["trigger"],
    status: row.status as Run["status"],
    dryRun: row.dryRun,
    startedBy: row.startedBy,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    summary: asRecord<RunSummary | null>(row.summary),
    error: row.error,
    traceId: row.traceId,
    scope: asRecord<RunScope>(row.scope),
    threadId: row.threadId,
    workspace: asRecord<RunWorkspace>(row.workspace),
  };
}

function toFinding(row: Finding) {
  return {
    id: row.id,
    runId: row.runId,
    issueType: row.issueType,
    objectType: row.objectType,
    objectIds: row.objectIds,
    detected: row.detected,
    detector: row.detector,
    severity: row.severity,
    status: row.status,
    createdAt: row.createdAt,
  };
}

function fromFinding(row: typeof schema.findings.$inferSelect): Finding {
  return {
    id: row.id,
    runId: row.runId,
    issueType: row.issueType as Finding["issueType"],
    objectType: row.objectType as Finding["objectType"],
    objectIds: asRecord<string[]>(row.objectIds),
    detected: asRecord<Record<string, unknown>>(row.detected),
    detector: row.detector,
    severity: row.severity as Finding["severity"],
    status: row.status as Finding["status"],
    createdAt: row.createdAt,
  };
}

function toEvidence(row: Evidence) {
  return {
    id: row.id,
    findingId: row.findingId,
    runId: row.runId,
    source: row.source,
    field: row.field,
    value: row.value,
    observedAt: row.observedAt,
    note: row.note,
  };
}

function fromEvidence(row: typeof schema.evidence.$inferSelect): Evidence {
  return { ...row, value: row.value };
}

function toProposal(row: Proposal) {
  return { ...row };
}

function toProposalPatch(patch: Partial<Proposal>) {
  const { id: _id, ...rest } = patch;
  return rest;
}

function fromProposal(row: typeof schema.proposals.$inferSelect): Proposal {
  return {
    ...row,
    issueType: row.issueType as Proposal["issueType"],
    objectType: row.objectType as Proposal["objectType"],
    objectIds: asRecord<string[]>(row.objectIds),
    actionType: row.actionType as Proposal["actionType"],
    changes: asRecord<Proposal["changes"]>(row.changes),
    severity: row.severity as Proposal["severity"],
    risk: row.risk as Proposal["risk"],
    evidenceIds: asRecord<string[]>(row.evidenceIds),
    policyOutcome: row.policyOutcome as Proposal["policyOutcome"],
    policyReasons: asRecord<Proposal["policyReasons"]>(row.policyReasons),
    status: row.status as Proposal["status"],
    rollbackSnapshot: asRecord<Proposal["rollbackSnapshot"]>(row.rollbackSnapshot),
    matchType: row.matchType as Proposal["matchType"],
    expectedModifiedAt: asRecord<Record<string, string | null>>(row.expectedModifiedAt),
  };
}

function toApproval(row: Approval) {
  return { ...row };
}

function fromApproval(row: typeof schema.approvals.$inferSelect): Approval {
  return {
    ...row,
    decision: row.decision as Approval["decision"],
    channel: row.channel as Approval["channel"],
    editedChanges: asRecord<Approval["editedChanges"]>(row.editedChanges),
  };
}

function toAction(row: ActionResult) {
  return { ...row };
}

function fromAction(row: typeof schema.actionResults.$inferSelect): ActionResult {
  return {
    ...row,
    status: row.status as ActionResult["status"],
    before: asRecord<Record<string, unknown>>(row.before),
    after: asRecord<Record<string, unknown>>(row.after),
  };
}

function toSpan(span: TraceSpan) {
  return { ...span };
}

function toSpanPatch(patch: Partial<TraceSpan>) {
  const { id: _id, ...rest } = patch;
  return rest;
}

function fromSpan(row: typeof schema.traceSpans.$inferSelect): TraceSpan {
  return {
    ...row,
    kind: row.kind as TraceSpan["kind"],
    status: row.status as TraceSpan["status"],
    input: row.input,
    output: row.output,
    metadata: asRecord<Record<string, unknown>>(row.metadata),
  };
}

function toAudit(row: AuditLogEntry) {
  return { ...row };
}

function toAuditPatch(patch: Partial<AuditLogEntry>) {
  const { id: _id, ...rest } = patch;
  return rest;
}

function fromAudit(row: typeof schema.auditLog.$inferSelect): AuditLogEntry {
  return {
    ...row,
    actor: row.actor as AuditLogEntry["actor"],
    payload: asRecord<Record<string, unknown>>(row.payload),
    notionSyncStatus: row.notionSyncStatus as AuditLogEntry["notionSyncStatus"],
  };
}

function toNotification(row: NotificationRecord) {
  return { ...row };
}

function fromNotification(row: typeof schema.notifications.$inferSelect): NotificationRecord {
  return {
    ...row,
    channel: row.channel as NotificationRecord["channel"],
    status: row.status as NotificationRecord["status"],
    payload: asRecord<Record<string, unknown>>(row.payload),
  };
}

