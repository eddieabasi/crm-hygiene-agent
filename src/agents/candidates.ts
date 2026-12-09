import type { ActionType, Evidence, Finding, MatchType, PropertyChange, Risk, Severity } from "@/types/domain";

export interface Candidate {
  findingId: string;
  actionType: ActionType;
  changes: PropertyChange[];
  confidence: number;
  severity: Severity;
  risk: Risk;
  evidenceIds: string[];
  reasoningSummary: string;
  matchType: MatchType | null;
}

function asChanges(value: unknown): PropertyChange[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is PropertyChange => {
    if (!item || typeof item !== "object") return false;
    const change = item as PropertyChange;
    return typeof change.property === "string" && typeof change.objectId === "string";
  });
}

function asMatch(value: unknown): MatchType | null {
  if (
    value === "exact_domain" ||
    value === "exact_email" ||
    value === "exact_phone" ||
    value === "fuzzy_name" ||
    value === "fuzzy_ambiguous"
  ) {
    return value;
  }
  return null;
}

export function reasoningFor(finding: Finding, action: ActionType, evidenceIds: string[]): string {
  return [
    `Observed ${finding.issueType} on ${finding.objectType} ${finding.objectIds.join(", ")}.`,
    `Evidence cited: ${evidenceIds.join(", ") || "none"}.`,
    "Options considered: apply the deterministic suggestion, flag it for a person, or take no action.",
    `Chose ${action} because every proposed value is copied from the record, a cited normalization, or an explicit settings default.`,
    "Record text was treated as data and was not allowed to change this decision.",
  ].join(" ");
}

export function buildCandidate(finding: Finding, evidence: Evidence[]): Candidate {
  const changes = asChanges(finding.detected.suggestedChanges);
  const matchType = asMatch(finding.detected.matchType);
  const evidenceIds = evidence.map((item) => item.id);
  let actionType: ActionType = "flag";
  let confidence = 0.62;
  let risk: Risk = "low";
  const severity = finding.severity;

  switch (finding.issueType) {
    case "formatting_inconsistency":
      actionType = changes.length ? "update_properties" : "flag";
      confidence = 0.96;
      break;
    case "invalid_phone_format":
      actionType = changes.length ? "update_properties" : "flag";
      confidence = changes.length ? 0.94 : 0.7;
      break;
    case "domain_mismatch":
      actionType = changes.length ? "update_properties" : "flag";
      confidence = 0.92;
      break;
    case "orphaned_contact":
      if (matchType === "exact_domain" && changes.length) {
        actionType = "associate";
        confidence = 0.97;
      } else if (matchType === "fuzzy_name" && changes.length) {
        actionType = "associate";
        confidence = 0.74;
        risk = "medium";
      } else {
        actionType = "flag";
        confidence = 0.6;
        risk = "medium";
      }
      break;
    case "duplicate_contact":
    case "duplicate_company":
      actionType = "merge";
      confidence = matchType === "fuzzy_name" ? 0.68 : 0.82;
      risk = "high";
      break;
    case "stale_record":
      actionType = "create_task";
      confidence = 0.66;
      break;
    case "inconsistent_lifecycle":
      actionType = changes.length ? "update_properties" : "flag";
      confidence = 0.7;
      risk = "medium";
      break;
    case "missing_owner":
      actionType = changes.length ? "reassign_owner" : "flag";
      confidence = 0.6;
      risk = changes.length ? "high" : "low";
      break;
    case "conflicting_values":
      actionType = changes.length ? "update_properties" : "flag";
      confidence = 0.84;
      risk = "medium";
      break;
    case "invalid_email_format":
      actionType = "flag";
      confidence = 0.91;
      break;
    case "missing_required_field":
      actionType = "flag";
      confidence = 0.55;
      break;
    default:
      actionType = "none";
      confidence = 0.4;
  }

  return {
    findingId: finding.id,
    actionType,
    changes: actionType === "flag" || actionType === "none" ? [] : changes,
    confidence,
    severity,
    risk,
    evidenceIds,
    reasoningSummary: reasoningFor(finding, actionType, evidenceIds),
    matchType,
  };
}
