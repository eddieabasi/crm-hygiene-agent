import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

export const runs = pgTable(
  "runs",
  {
    id: text("id").primaryKey(),
    trigger: text("trigger").notNull(),
    status: text("status").notNull(),
    dryRun: boolean("dry_run").notNull(),
    startedBy: text("started_by"),
    startedAt: ts("started_at").notNull(),
    finishedAt: ts("finished_at"),
    summary: jsonb("summary"),
    error: text("error"),
    traceId: text("trace_id").notNull(),
    scope: jsonb("scope").notNull(),
    threadId: text("thread_id").notNull(),
    workspace: jsonb("workspace").notNull(),
  },
  (table) => [
    index("runs_status_idx").on(table.status),
    index("runs_trace_idx").on(table.traceId),
    index("runs_started_idx").on(table.startedAt),
  ],
);

export const findings = pgTable(
  "findings",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    issueType: text("issue_type").notNull(),
    objectType: text("object_type").notNull(),
    objectIds: jsonb("object_ids").notNull(),
    detected: jsonb("detected").notNull(),
    detector: text("detector").notNull(),
    severity: text("severity").notNull(),
    status: text("status").notNull(),
    createdAt: ts("created_at").notNull(),
  },
  (table) => [index("findings_run_idx").on(table.runId), index("findings_status_idx").on(table.status)],
);

export const evidence = pgTable(
  "evidence",
  {
    id: text("id").primaryKey(),
    findingId: text("finding_id").notNull(),
    runId: text("run_id").notNull(),
    source: text("source").notNull(),
    field: text("field").notNull(),
    value: jsonb("value"),
    observedAt: ts("observed_at").notNull(),
    note: text("note").notNull(),
  },
  (table) => [index("evidence_finding_idx").on(table.findingId), index("evidence_run_idx").on(table.runId)],
);

export const proposals = pgTable(
  "proposals",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    findingId: text("finding_id").notNull(),
    issueType: text("issue_type").notNull(),
    objectType: text("object_type").notNull(),
    objectIds: jsonb("object_ids").notNull(),
    actionType: text("action_type").notNull(),
    changes: jsonb("changes").notNull(),
    confidence: doublePrecision("confidence").notNull(),
    severity: text("severity").notNull(),
    risk: text("risk").notNull(),
    reasoningSummary: text("reasoning_summary").notNull(),
    evidenceIds: jsonb("evidence_ids").notNull(),
    policyOutcome: text("policy_outcome"),
    policyReasons: jsonb("policy_reasons").notNull(),
    policyVersion: text("policy_version").notNull(),
    status: text("status").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    actionVersion: integer("action_version").notNull(),
    rollbackSnapshot: jsonb("rollback_snapshot"),
    notionPageId: text("notion_page_id"),
    matchType: text("match_type"),
    expectedModifiedAt: jsonb("expected_modified_at").notNull(),
    createdAt: ts("created_at").notNull(),
    updatedAt: ts("updated_at").notNull(),
  },
  (table) => [
    index("proposals_run_idx").on(table.runId),
    index("proposals_status_idx").on(table.status),
    index("proposals_finding_idx").on(table.findingId),
    uniqueIndex("proposals_idempotency_idx").on(table.idempotencyKey),
  ],
);

export const approvals = pgTable(
  "approvals",
  {
    id: text("id").primaryKey(),
    proposalId: text("proposal_id").notNull(),
    decision: text("decision").notNull(),
    approver: text("approver").notNull(),
    channel: text("channel").notNull(),
    comment: text("comment"),
    editedChanges: jsonb("edited_changes"),
    createdAt: ts("created_at").notNull(),
  },
  (table) => [index("approvals_proposal_idx").on(table.proposalId), index("approvals_created_idx").on(table.createdAt)],
);

export const actionResults = pgTable(
  "action_results",
  {
    id: text("id").primaryKey(),
    proposalId: text("proposal_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull(),
    before: jsonb("before").notNull(),
    after: jsonb("after").notNull(),
    hubspotRequestId: text("hubspot_request_id"),
    error: text("error"),
    executedAt: ts("executed_at").notNull(),
  },
  (table) => [
    index("action_results_proposal_idx").on(table.proposalId),
    uniqueIndex("action_results_idempotency_idx").on(table.idempotencyKey),
  ],
);

export const traceSpans = pgTable(
  "trace_spans",
  {
    id: text("id").primaryKey(),
    parentSpanId: text("parent_span_id"),
    runId: text("run_id").notNull(),
    traceId: text("trace_id").notNull(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    agent: text("agent"),
    status: text("status").notNull(),
    startedAt: ts("started_at").notNull(),
    endedAt: ts("ended_at"),
    durationMs: integer("duration_ms"),
    input: jsonb("input"),
    output: jsonb("output"),
    error: text("error"),
    metadata: jsonb("metadata").notNull(),
  },
  (table) => [
    index("trace_spans_trace_idx").on(table.traceId),
    index("trace_spans_run_idx").on(table.runId),
    index("trace_spans_started_idx").on(table.startedAt),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    proposalId: text("proposal_id"),
    eventType: text("event_type").notNull(),
    actor: text("actor").notNull(),
    payload: jsonb("payload").notNull(),
    notionPageId: text("notion_page_id"),
    notionSyncStatus: text("notion_sync_status").notNull(),
    createdAt: ts("created_at").notNull(),
  },
  (table) => [
    index("audit_log_run_idx").on(table.runId),
    index("audit_log_proposal_idx").on(table.proposalId),
    index("audit_log_sync_idx").on(table.notionSyncStatus),
    index("audit_log_created_idx").on(table.createdAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    runId: text("run_id"),
    proposalId: text("proposal_id"),
    channel: text("channel").notNull(),
    type: text("type").notNull(),
    status: text("status").notNull(),
    providerId: text("provider_id"),
    error: text("error"),
    payload: jsonb("payload").notNull(),
    createdAt: ts("created_at").notNull(),
  },
  (table) => [index("notifications_run_idx").on(table.runId), index("notifications_proposal_idx").on(table.proposalId)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    payloadHash: text("payload_hash").notNull(),
    receivedAt: ts("received_at").notNull(),
  },
  (table) => [uniqueIndex("webhook_events_source_external_idx").on(table.source, table.externalId)],
);
