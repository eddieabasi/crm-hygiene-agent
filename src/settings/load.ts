import { getEnv, splitList } from "@/lib/env";
import type { CrmStore } from "@/db/store";
import { DEFAULT_SETTINGS } from "@/settings/defaults";
import type { HygieneSettings, IssueType, Severity } from "@/types/domain";
import { ISSUE_TYPES, SEVERITIES } from "@/types/domain";

const SETTINGS_KEY = "hygiene";

function isSeverity(value: unknown): value is Severity {
  return typeof value === "string" && (SEVERITIES as readonly string[]).includes(value);
}

function isIssueType(value: string): value is IssueType {
  return (ISSUE_TYPES as readonly string[]).includes(value);
}

export function mergeSettings(stored: unknown, env = getEnv()): HygieneSettings {
  const base: HygieneSettings = structuredClone(DEFAULT_SETTINGS);
  if (stored && typeof stored === "object") {
    const incoming = stored as Partial<HygieneSettings>;
    if (incoming.requiredFields) {
      base.requiredFields = {
        contact: incoming.requiredFields.contact ?? base.requiredFields.contact,
        company: incoming.requiredFields.company ?? base.requiredFields.company,
      };
    }
    if (typeof incoming.staleAfterDays === "number") base.staleAfterDays = incoming.staleAfterDays;
    if (incoming.severityOverrides && typeof incoming.severityOverrides === "object") {
      for (const [key, value] of Object.entries(incoming.severityOverrides)) {
        if (isIssueType(key) && isSeverity(value)) base.severityOverrides[key] = value;
      }
    }
    if (typeof incoming.autoExecuteMinConfidence === "number") {
      base.autoExecuteMinConfidence = incoming.autoExecuteMinConfidence;
    }
    if (typeof incoming.dryRun === "boolean") base.dryRun = incoming.dryRun;
    if (typeof incoming.killSwitch === "boolean") base.killSwitch = incoming.killSwitch;
    if (typeof incoming.allowMerge === "boolean") base.allowMerge = incoming.allowMerge;
    if (typeof incoming.allowDelete === "boolean") base.allowDelete = incoming.allowDelete;
    if (typeof incoming.approvalExpiryDays === "number") base.approvalExpiryDays = incoming.approvalExpiryDays;
    if (typeof incoming.duplicateNameThreshold === "number") {
      base.duplicateNameThreshold = incoming.duplicateNameThreshold;
    }
    if (typeof incoming.orphanNameThreshold === "number") base.orphanNameThreshold = incoming.orphanNameThreshold;
    if (typeof incoming.maxRecords === "number") base.maxRecords = incoming.maxRecords;
    if (typeof incoming.pageSize === "number") base.pageSize = Math.min(100, incoming.pageSize);
    if (typeof incoming.defaultOwnerId === "string" || incoming.defaultOwnerId === null) {
      base.defaultOwnerId = incoming.defaultOwnerId;
    }
    if (Array.isArray(incoming.disposableEmailDomains)) {
      base.disposableEmailDomains = incoming.disposableEmailDomains.map((d) => d.toLowerCase());
    }
    if (Array.isArray(incoming.approverEmails)) base.approverEmails = incoming.approverEmails;
    if (Array.isArray(incoming.slackApproverUserIds)) base.slackApproverUserIds = incoming.slackApproverUserIds;
    if (typeof incoming.slackChannelId === "string" || incoming.slackChannelId === null) {
      base.slackChannelId = incoming.slackChannelId;
    }
    if (Array.isArray(incoming.emailRecipients)) base.emailRecipients = incoming.emailRecipients;
    if (incoming.branding) base.branding = { ...base.branding, ...incoming.branding };
  }

  base.autoExecuteMinConfidence = Math.max(base.autoExecuteMinConfidence, env.AUTO_EXECUTE_MIN_CONFIDENCE);
  if (env.DRY_RUN === "true") base.dryRun = true;
  if (env.AUTOMATION_KILL_SWITCH === "true") base.killSwitch = true;
  if (env.ALLOW_MERGE !== "true") base.allowMerge = false;
  base.approvalExpiryDays = base.approvalExpiryDays || env.APPROVAL_EXPIRY_DAYS;
  base.portalId = env.HUBSPOT_PORTAL_ID ?? base.portalId;
  const slackApprovers = splitList(env.SLACK_APPROVER_USER_IDS);
  if (slackApprovers.length > 0) base.slackApproverUserIds = slackApprovers;
  if (env.SLACK_CHANNEL_ID) base.slackChannelId = env.SLACK_CHANNEL_ID;
  const recipients = splitList(env.EMAIL_NOTIFY_TO);
  if (recipients.length > 0 && base.emailRecipients.length === 0) base.emailRecipients = recipients;
  if (env.EMAIL_REPLY_TO) base.branding.replyTo = env.EMAIL_REPLY_TO;
  return base;
}

export async function loadSettings(store: CrmStore): Promise<HygieneSettings> {
  const stored = await store.getSetting(SETTINGS_KEY);
  return mergeSettings(stored);
}

export async function saveSettings(store: CrmStore, settings: HygieneSettings): Promise<HygieneSettings> {
  await store.setSetting(SETTINGS_KEY, settings);
  return mergeSettings(settings);
}

export { SETTINGS_KEY };
