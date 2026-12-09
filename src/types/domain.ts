export const ISSUE_TYPES = [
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
] as const;

export type IssueType = (typeof ISSUE_TYPES)[number];

export const OBJECT_TYPES = ["contact", "company"] as const;
export type ObjectType = (typeof OBJECT_TYPES)[number];

export const SEVERITIES = ["low", "medium", "high"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const RISKS = ["low", "medium", "high"] as const;
export type Risk = (typeof RISKS)[number];

export const ACTION_TYPES = [
  "update_properties",
  "associate",
  "create_task",
  "flag",
  "merge",
  "delete",
  "reassign_owner",
  "none",
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const POLICY_OUTCOMES = ["auto_execute", "needs_approval", "blocked", "no_action"] as const;
export type PolicyOutcome = (typeof POLICY_OUTCOMES)[number];

export const PROPOSAL_STATUSES = [
  "proposed",
  "auto_approved",
  "pending_approval",
  "approved",
  "rejected",
  "expired",
  "executed",
  "failed",
  "skipped",
  "dry_run",
] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const RUN_STATUSES = [
  "queued",
  "running",
  "waiting_approval",
  "completed",
  "failed",
  "cancelled",
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const RUN_TRIGGERS = ["manual", "cron", "api"] as const;
export type RunTrigger = (typeof RUN_TRIGGERS)[number];

export const APPROVAL_CHANNELS = ["dashboard", "slack", "email"] as const;
export type ApprovalChannel = (typeof APPROVAL_CHANNELS)[number];

export const MATCH_TYPES = [
  "exact_domain",
  "exact_email",
  "exact_phone",
  "fuzzy_name",
  "fuzzy_ambiguous",
] as const;
export type MatchType = (typeof MATCH_TYPES)[number];

export interface PropertyChange {
  objectType: ObjectType;
  objectId: string;
  property: string;
  before: string | null;
  after: string | null;
}

export interface HubSpotRecord {
  id: string;
  objectType: ObjectType;
  properties: Record<string, string | null>;
  associations: { companies: string[]; contacts: string[] };
  updatedAt: string | null;
}

export interface Finding {
  id: string;
  runId: string;
  issueType: IssueType;
  objectType: ObjectType;
  objectIds: string[];
  detected: Record<string, unknown>;
  detector: string;
  severity: Severity;
  status: "open" | "researched" | "decided" | "error";
  createdAt: string;
}

export interface Evidence {
  id: string;
  findingId: string;
  runId: string;
  source: string;
  field: string;
  value: unknown;
  observedAt: string;
  note: string;
}

export interface PolicyReason {
  rule: string;
  passed: boolean;
  detail: string;
}

export interface Proposal {
  id: string;
  runId: string;
  findingId: string;
  issueType: IssueType;
  objectType: ObjectType;
  objectIds: string[];
  actionType: ActionType;
  changes: PropertyChange[];
  confidence: number;
  severity: Severity;
  risk: Risk;
  reasoningSummary: string;
  evidenceIds: string[];
  policyOutcome: PolicyOutcome | null;
  policyReasons: PolicyReason[];
  policyVersion: string;
  status: ProposalStatus;
  idempotencyKey: string;
  actionVersion: number;
  rollbackSnapshot: Record<string, Record<string, string | null>> | null;
  notionPageId: string | null;
  matchType: MatchType | null;
  expectedModifiedAt: Record<string, string | null>;
  createdAt: string;
  updatedAt: string;
}

export interface Approval {
  id: string;
  proposalId: string;
  decision: "approve" | "reject";
  approver: string;
  channel: ApprovalChannel;
  comment: string | null;
  editedChanges: PropertyChange[] | null;
  createdAt: string;
}

export interface ActionResult {
  id: string;
  proposalId: string;
  idempotencyKey: string;
  status: "executed" | "skipped" | "failed" | "dry_run";
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  hubspotRequestId: string | null;
  error: string | null;
  executedAt: string;
}

export interface TraceSpan {
  id: string;
  parentSpanId: string | null;
  runId: string;
  traceId: string;
  kind:
    | "run"
    | "supervisor"
    | "agent"
    | "llm"
    | "tool"
    | "policy"
    | "approval"
    | "notification"
    | "audit";
  name: string;
  agent: string | null;
  status: "running" | "ok" | "error";
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  input: unknown;
  output: unknown;
  error: string | null;
  metadata: Record<string, unknown>;
}

export interface AuditLogEntry {
  id: string;
  runId: string;
  proposalId: string | null;
  eventType: string;
  actor: "system" | "agent" | "user";
  payload: Record<string, unknown>;
  notionPageId: string | null;
  notionSyncStatus: "pending" | "synced" | "failed" | "not_applicable";
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  runId: string | null;
  proposalId: string | null;
  channel: "slack" | "email" | "notion";
  type: string;
  status: "sent" | "failed" | "skipped";
  providerId: string | null;
  error: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface WebhookEvent {
  id: string;
  source: string;
  externalId: string;
  payloadHash: string;
  receivedAt: string;
}

export interface RunScope {
  objectTypes: ObjectType[];
  since: string | null;
  maxRecords: number;
}

export interface RunSummary {
  findings: number;
  byIssueType: Record<string, number>;
  proposals: number;
  autoExecuted: number;
  awaitingApproval: number;
  approved: number;
  rejected: number;
  expired: number;
  failed: number;
  dryRun: number;
  skipped: number;
  blocked: number;
  scanSummary: string | null;
}

export interface RunWorkspace {
  companies: HubSpotRecord[];
  contacts: HubSpotRecord[];
  companyAfter: string | null;
  contactAfter: string | null;
  companiesDone: boolean;
  contactsDone: boolean;
  scanComplete: boolean;
  researchComplete: boolean;
  decisionComplete: boolean;
  notified: boolean;
  auditComplete: boolean;
  continuation: number;
  scanSummary: string | null;
}

export interface Run {
  id: string;
  trigger: RunTrigger;
  status: RunStatus;
  dryRun: boolean;
  startedBy: string | null;
  startedAt: string;
  finishedAt: string | null;
  summary: RunSummary | null;
  error: string | null;
  traceId: string;
  scope: RunScope;
  threadId: string;
  workspace: RunWorkspace;
}

export interface BrandingSettings {
  senderName: string;
  logoUrl: string;
  brandColor: string;
  footerText: string;
  replyTo: string;
}

export interface HygieneSettings {
  requiredFields: { contact: string[]; company: string[] };
  staleAfterDays: number;
  severityOverrides: Partial<Record<IssueType, Severity>>;
  autoExecuteMinConfidence: number;
  dryRun: boolean;
  killSwitch: boolean;
  allowMerge: boolean;
  allowDelete: boolean;
  approvalExpiryDays: number;
  duplicateNameThreshold: number;
  orphanNameThreshold: number;
  maxRecords: number;
  pageSize: number;
  defaultOwnerId: string | null;
  disposableEmailDomains: string[];
  approverEmails: string[];
  slackApproverUserIds: string[];
  slackChannelId: string | null;
  emailRecipients: string[];
  branding: BrandingSettings;
  portalId: string | null;
}

export interface DetectorHit {
  issueType: IssueType;
  objectType: ObjectType;
  objectIds: string[];
  severity: Severity;
  detector: string;
  detected: Record<string, unknown>;
  evidence: Array<Omit<Evidence, "id" | "findingId" | "runId">>;
  suggestedChanges: PropertyChange[];
  matchType: MatchType | null;
  expectedModifiedAt: Record<string, string | null>;
}
