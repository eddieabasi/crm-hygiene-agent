import type {
  ActionResult,
  Approval,
  AuditLogEntry,
  Evidence,
  Finding,
  NotificationRecord,
  Proposal,
  ProposalStatus,
  Run,
  TraceSpan,
  WebhookEvent,
} from "@/types/domain";

export interface ProposalFilter {
  runId?: string;
  status?: ProposalStatus | ProposalStatus[];
}

export interface CrmStore {
  createRun(run: Run): Promise<void>;
  updateRun(id: string, patch: Partial<Run>): Promise<void>;
  getRun(id: string): Promise<Run | null>;
  listRuns(limit?: number): Promise<Run[]>;
  upsertFindings(rows: Finding[]): Promise<void>;
  listFindings(runId: string): Promise<Finding[]>;
  upsertEvidence(rows: Evidence[]): Promise<void>;
  listEvidence(runId: string): Promise<Evidence[]>;
  listEvidenceForFinding(findingId: string): Promise<Evidence[]>;
  upsertProposals(rows: Proposal[]): Promise<void>;
  updateProposal(id: string, patch: Partial<Proposal>): Promise<void>;
  getProposal(id: string): Promise<Proposal | null>;
  listProposals(filter?: ProposalFilter): Promise<Proposal[]>;
  insertApproval(row: Approval): Promise<void>;
  listApprovals(proposalId: string): Promise<Approval[]>;
  insertActionResult(row: ActionResult): Promise<void>;
  listActionResults(proposalId?: string): Promise<ActionResult[]>;
  getActionResultByKey(idempotencyKey: string): Promise<ActionResult | null>;
  insertSpan(span: TraceSpan): Promise<void>;
  updateSpan(id: string, patch: Partial<TraceSpan>): Promise<void>;
  listSpans(traceId: string): Promise<TraceSpan[]>;
  insertAudit(row: AuditLogEntry): Promise<void>;
  updateAudit(id: string, patch: Partial<AuditLogEntry>): Promise<void>;
  listAudit(filter?: { runId?: string; notionSyncStatus?: AuditLogEntry["notionSyncStatus"] }): Promise<AuditLogEntry[]>;
  insertNotification(row: NotificationRecord): Promise<void>;
  listNotifications(filter?: { runId?: string; proposalId?: string }): Promise<NotificationRecord[]>;
  getSetting(key: string): Promise<unknown | null>;
  setSetting(key: string, value: unknown): Promise<void>;
  listSettings(): Promise<Record<string, unknown>>;
  insertWebhookEvent(row: WebhookEvent): Promise<boolean>;
  hasWebhookEvent(source: string, externalId: string): Promise<boolean>;
}
