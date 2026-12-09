import { z } from "zod";
import { getStore } from "@/db";
import { requireUser } from "@/lib/auth";
import { assertSameOrigin, fail, json, readJson } from "@/lib/http";
import { loadSettings, saveSettings } from "@/settings/load";
import { ISSUE_TYPES, SEVERITIES } from "@/types/domain";

const settingsSchema = z.object({
  requiredFields: z.object({ contact: z.array(z.string()), company: z.array(z.string()) }),
  staleAfterDays: z.number().int().positive(),
  severityOverrides: z.record(z.enum(ISSUE_TYPES), z.enum(SEVERITIES)).optional(),
  autoExecuteMinConfidence: z.number().min(0).max(1),
  dryRun: z.boolean(),
  killSwitch: z.boolean(),
  allowMerge: z.boolean(),
  allowDelete: z.boolean(),
  approvalExpiryDays: z.number().int().positive(),
  duplicateNameThreshold: z.number().min(0).max(1),
  orphanNameThreshold: z.number().min(0).max(1),
  maxRecords: z.number().int().positive(),
  pageSize: z.number().int().positive().max(100),
  defaultOwnerId: z.string().nullable(),
  disposableEmailDomains: z.array(z.string()),
  approverEmails: z.array(z.string()),
  slackApproverUserIds: z.array(z.string()),
  slackChannelId: z.string().nullable(),
  emailRecipients: z.array(z.string()),
  branding: z.object({
    senderName: z.string(),
    logoUrl: z.string(),
    brandColor: z.string(),
    footerText: z.string(),
    replyTo: z.string(),
  }),
  portalId: z.string().nullable(),
});

export async function GET() {
  try {
    await requireUser();
    return json({ settings: await loadSettings(await getStore()) });
  } catch (error) {
    return fail(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    await requireUser();
    const body = await readJson(request, settingsSchema);
    const settings = await saveSettings(await getStore(), { ...body, severityOverrides: body.severityOverrides ?? {} });
    return json({ settings });
  } catch (error) {
    return fail(error);
  }
}
