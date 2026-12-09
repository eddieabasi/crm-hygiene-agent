import type { HygieneSettings, IssueType, Severity } from "@/types/domain";

export const DEFAULT_DISPOSABLE_DOMAINS = [
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "tempmail.com",
  "yopmail.com",
  "trashmail.com",
  "sharklasers.com",
  "dispostable.com",
];

export const DEFAULT_SETTINGS: HygieneSettings = {
  requiredFields: {
    contact: ["email", "firstname", "lastname", "lifecyclestage"],
    company: ["name", "domain", "lifecyclestage"],
  },
  staleAfterDays: 180,
  severityOverrides: {},
  autoExecuteMinConfidence: 0.9,
  dryRun: true,
  killSwitch: false,
  allowMerge: false,
  allowDelete: false,
  approvalExpiryDays: 7,
  duplicateNameThreshold: 0.9,
  orphanNameThreshold: 0.9,
  maxRecords: 200,
  pageSize: 100,
  defaultOwnerId: null,
  disposableEmailDomains: DEFAULT_DISPOSABLE_DOMAINS,
  approverEmails: [],
  slackApproverUserIds: [],
  slackChannelId: null,
  emailRecipients: [],
  branding: {
    senderName: "CRM Hygiene",
    logoUrl: "",
    brandColor: "#b85c38",
    footerText: "CRM Hygiene Agent — changes are policy-checked and audited.",
    replyTo: "",
  },
  portalId: null,
};

export const ISSUE_DEFAULT_SEVERITY: Record<IssueType, Severity> = {
  missing_required_field: "low",
  invalid_email_format: "low",
  invalid_phone_format: "low",
  duplicate_contact: "high",
  duplicate_company: "high",
  orphaned_contact: "medium",
  stale_record: "low",
  inconsistent_lifecycle: "medium",
  missing_owner: "low",
  formatting_inconsistency: "low",
  domain_mismatch: "low",
  conflicting_values: "medium",
};

export function severityFor(issueType: IssueType, settings: HygieneSettings): Severity {
  return settings.severityOverrides[issueType] ?? ISSUE_DEFAULT_SEVERITY[issueType];
}
