import type {
  ActionType,
  HygieneSettings,
  IssueType,
  PolicyOutcome,
  PolicyReason,
  Proposal,
  Severity,
} from "@/types/domain";

export const POLICY_VERSION = "2026.1";

const AUTO_UPDATE_ISSUES = new Set<IssueType>([
  "formatting_inconsistency",
  "invalid_phone_format",
  "domain_mismatch",
]);

const WRITE_ACTIONS = new Set<ActionType>([
  "update_properties",
  "associate",
  "create_task",
  "merge",
  "delete",
  "reassign_owner",
]);

export interface PolicyInput {
  actionType: ActionType;
  issueType: IssueType;
  severity: Severity;
  risk: Proposal["risk"];
  confidence: number;
  matchType: Proposal["matchType"];
  changes: Proposal["changes"];
  recordChanged: boolean;
  settings: HygieneSettings;
  dryRun: boolean;
}

export interface PolicyDecision {
  outcome: PolicyOutcome;
  reasons: PolicyReason[];
  version: string;
}

function reason(rule: string, passed: boolean, detail: string): PolicyReason {
  return { rule, passed, detail };
}

export function isProtectedProperty(property: string): boolean {
  return property === "lifecyclestage" || property === "hubspot_owner_id" || property === "email";
}

export function calibrateConfidence(input: {
  confidence: number;
  evidenceCount: number;
  recordChanged: boolean;
  touchesProtected: boolean;
}): { confidence: number; notes: string[] } {
  let cap = 1;
  const notes: string[] = [];
  if (input.evidenceCount < 1) {
    cap = Math.min(cap, 0.5);
    notes.push("Capped at 0.50 because no evidence was cited.");
  }
  if (input.touchesProtected) {
    cap = Math.min(cap, 0.7);
    notes.push("Capped at 0.70 because the change touches a protected field.");
  }
  if (input.recordChanged) {
    cap = Math.min(cap, 0.4);
    notes.push("Capped at 0.40 because the record changed after the scan.");
  }
  return { confidence: Math.min(Math.max(input.confidence, 0), cap), notes };
}

export function evaluatePolicy(input: PolicyInput): PolicyDecision {
  const reasons: PolicyReason[] = [];
  const forces = new Set<PolicyOutcome>();

  const deleteBlocked = input.actionType === "delete" && !input.settings.allowDelete;
  const mergeBlocked = input.actionType === "merge" && !input.settings.allowMerge;
  reasons.push(
    reason(
      "action_allowed",
      !deleteBlocked && !mergeBlocked,
      deleteBlocked
        ? "Deletes are disabled."
        : mergeBlocked
          ? "Merges are disabled (ALLOW_MERGE is false)."
          : `Action ${input.actionType} is allowed by configuration.`,
    ),
  );
  if (deleteBlocked || mergeBlocked) forces.add("blocked");

  const kill = input.settings.killSwitch && WRITE_ACTIONS.has(input.actionType);
  reasons.push(
    reason(
      "kill_switch",
      !kill,
      kill ? "Automation kill switch is on. CRM writes are blocked." : "Kill switch is off.",
    ),
  );
  if (kill) forces.add("blocked");

  if (input.actionType === "none") {
    reasons.push(reason("actionable", false, "No CRM action was proposed."));
    forces.add("no_action");
  } else {
    reasons.push(reason("actionable", true, "The proposal names an action."));
  }

  const destructive =
    input.actionType === "merge" || input.actionType === "delete" || input.actionType === "reassign_owner";
  reasons.push(
    reason(
      "destructive_action",
      !destructive,
      destructive ? `${input.actionType} always requires human approval.` : "Action is not in the always-approve set.",
    ),
  );
  if (destructive && !forces.has("blocked")) forces.add("needs_approval");

  const protectedChange = input.changes.some((change) => isProtectedProperty(change.property));
  reasons.push(
    reason(
      "protected_fields",
      !protectedChange,
      protectedChange
        ? "Lifecycle, owner, or email changes require approval."
        : "No protected properties are in the diff.",
    ),
  );
  if (protectedChange && !forces.has("blocked")) forces.add("needs_approval");

  const lowSeverity = input.severity === "low";
  reasons.push(
    reason(
      "severity_low",
      lowSeverity,
      lowSeverity ? "Severity is low." : `Severity ${input.severity} cannot auto-execute.`,
    ),
  );

  const lowRisk = input.risk === "low";
  reasons.push(reason("risk_low", lowRisk, lowRisk ? "Risk is low." : `Risk ${input.risk} cannot auto-execute.`));

  const confident = input.confidence >= input.settings.autoExecuteMinConfidence;
  reasons.push(
    reason(
      "confidence_threshold",
      confident,
      `Confidence ${input.confidence.toFixed(2)} vs minimum ${input.settings.autoExecuteMinConfidence.toFixed(2)}.`,
    ),
  );

  reasons.push(
    reason(
      "record_unchanged",
      !input.recordChanged,
      input.recordChanged ? "Record changed since the scan." : "Record matches the scanned snapshot.",
    ),
  );

  const allowlisted =
    (input.actionType === "update_properties" && AUTO_UPDATE_ISSUES.has(input.issueType)) ||
    (input.actionType === "associate" && input.matchType === "exact_domain") ||
    input.actionType === "flag";
  reasons.push(
    reason(
      "auto_allowlist",
      allowlisted,
      allowlisted
        ? "Action and issue type are on the auto-execute allowlist."
        : "Action is not on the auto-execute allowlist.",
    ),
  );

  reasons.push(
    reason(
      "dry_run",
      !input.dryRun,
      input.dryRun
        ? "Dry-run is on. Eligible writes are recorded and not sent to HubSpot."
        : "Dry-run is off.",
    ),
  );

  let outcome: PolicyOutcome;
  if (forces.has("blocked")) outcome = "blocked";
  else if (forces.has("no_action")) outcome = "no_action";
  else if (forces.has("needs_approval")) outcome = "needs_approval";
  else if (lowSeverity && lowRisk && confident && !input.recordChanged && allowlisted) outcome = "auto_execute";
  else outcome = "needs_approval";

  return { outcome, reasons, version: POLICY_VERSION };
}

export function proposalTouchesProtected(changes: Proposal["changes"]): boolean {
  return changes.some((change) => isProtectedProperty(change.property));
}
