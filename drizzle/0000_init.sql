CREATE TABLE "action_results" (
	"id" text PRIMARY KEY NOT NULL,
	"proposal_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"hubspot_request_id" text,
	"error" text,
	"executed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" text PRIMARY KEY NOT NULL,
	"proposal_id" text NOT NULL,
	"decision" text NOT NULL,
	"approver" text NOT NULL,
	"channel" text NOT NULL,
	"comment" text,
	"edited_changes" jsonb,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"proposal_id" text,
	"event_type" text NOT NULL,
	"actor" text NOT NULL,
	"payload" jsonb NOT NULL,
	"notion_page_id" text,
	"notion_sync_status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evidence" (
	"id" text PRIMARY KEY NOT NULL,
	"finding_id" text NOT NULL,
	"run_id" text NOT NULL,
	"source" text NOT NULL,
	"field" text NOT NULL,
	"value" jsonb,
	"observed_at" timestamp with time zone NOT NULL,
	"note" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "findings" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"issue_type" text NOT NULL,
	"object_type" text NOT NULL,
	"object_ids" jsonb NOT NULL,
	"detected" jsonb NOT NULL,
	"detector" text NOT NULL,
	"severity" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text,
	"proposal_id" text,
	"channel" text NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"provider_id" text,
	"error" text,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proposals" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"finding_id" text NOT NULL,
	"issue_type" text NOT NULL,
	"object_type" text NOT NULL,
	"object_ids" jsonb NOT NULL,
	"action_type" text NOT NULL,
	"changes" jsonb NOT NULL,
	"confidence" double precision NOT NULL,
	"severity" text NOT NULL,
	"risk" text NOT NULL,
	"reasoning_summary" text NOT NULL,
	"evidence_ids" jsonb NOT NULL,
	"policy_outcome" text,
	"policy_reasons" jsonb NOT NULL,
	"policy_version" text NOT NULL,
	"status" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"action_version" integer NOT NULL,
	"rollback_snapshot" jsonb,
	"notion_page_id" text,
	"match_type" text,
	"expected_modified_at" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" text PRIMARY KEY NOT NULL,
	"trigger" text NOT NULL,
	"status" text NOT NULL,
	"dry_run" boolean NOT NULL,
	"started_by" text,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"summary" jsonb,
	"error" text,
	"trace_id" text NOT NULL,
	"scope" jsonb NOT NULL,
	"thread_id" text NOT NULL,
	"workspace" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trace_spans" (
	"id" text PRIMARY KEY NOT NULL,
	"parent_span_id" text,
	"run_id" text NOT NULL,
	"trace_id" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"agent" text,
	"status" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"duration_ms" integer,
	"input" jsonb,
	"output" jsonb,
	"error" text,
	"metadata" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"payload_hash" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "action_results_proposal_idx" ON "action_results" USING btree ("proposal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "action_results_idempotency_idx" ON "action_results" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "approvals_proposal_idx" ON "approvals" USING btree ("proposal_id");--> statement-breakpoint
CREATE INDEX "approvals_created_idx" ON "approvals" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_log_run_idx" ON "audit_log" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "audit_log_proposal_idx" ON "audit_log" USING btree ("proposal_id");--> statement-breakpoint
CREATE INDEX "audit_log_sync_idx" ON "audit_log" USING btree ("notion_sync_status");--> statement-breakpoint
CREATE INDEX "audit_log_created_idx" ON "audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "evidence_finding_idx" ON "evidence" USING btree ("finding_id");--> statement-breakpoint
CREATE INDEX "evidence_run_idx" ON "evidence" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "findings_run_idx" ON "findings" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "findings_status_idx" ON "findings" USING btree ("status");--> statement-breakpoint
CREATE INDEX "notifications_run_idx" ON "notifications" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "notifications_proposal_idx" ON "notifications" USING btree ("proposal_id");--> statement-breakpoint
CREATE INDEX "proposals_run_idx" ON "proposals" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "proposals_status_idx" ON "proposals" USING btree ("status");--> statement-breakpoint
CREATE INDEX "proposals_finding_idx" ON "proposals" USING btree ("finding_id");--> statement-breakpoint
CREATE UNIQUE INDEX "proposals_idempotency_idx" ON "proposals" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "runs_status_idx" ON "runs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "runs_trace_idx" ON "runs" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "runs_started_idx" ON "runs" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "trace_spans_trace_idx" ON "trace_spans" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "trace_spans_run_idx" ON "trace_spans" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "trace_spans_started_idx" ON "trace_spans" USING btree ("started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_events_source_external_idx" ON "webhook_events" USING btree ("source","external_id");