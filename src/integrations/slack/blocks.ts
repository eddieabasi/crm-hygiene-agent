import type { KnownBlock } from "@slack/web-api";
import type { Proposal } from "@/types/domain";

export function diffText(proposal: Proposal): string {
  if (proposal.changes.length === 0) return "_No property changes._";
  return proposal.changes
    .map((change) => `• \`${change.property}\`: \`${change.before ?? "∅"}\` → \`${change.after ?? "∅"}\``)
    .join("\n");
}

export function approvalBlocks(proposal: Proposal, dashboardUrl: string): KnownBlock[] {
  return [
    {
      type: "header",
      text: { type: "plain_text", text: "CRM hygiene approval" },
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${proposal.issueType}* on ${proposal.objectType} \`${proposal.objectIds.join(", ")}\`\nConfidence *${proposal.confidence.toFixed(2)}* · severity *${proposal.severity}* · risk *${proposal.risk}*`,
      },
    },
    {
      type: "section",
      text: { type: "mrkdwn", text: proposal.reasoningSummary.slice(0, 2500) },
    },
    {
      type: "section",
      text: { type: "mrkdwn", text: diffText(proposal).slice(0, 2500) },
    },
    {
      type: "actions",
      block_id: `approval_${proposal.id}`,
      elements: [
        {
          type: "button",
          style: "primary",
          text: { type: "plain_text", text: "Approve" },
          action_id: "approve_proposal",
          value: proposal.id,
        },
        {
          type: "button",
          style: "danger",
          text: { type: "plain_text", text: "Reject" },
          action_id: "reject_proposal",
          value: proposal.id,
        },
        {
          type: "button",
          text: { type: "plain_text", text: "Open in dashboard" },
          action_id: "open_dashboard",
          url: dashboardUrl,
        },
      ],
    },
  ];
}

export function decidedBlocks(proposal: Proposal, decision: string, approver: string): KnownBlock[] {
  return [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${decision}* by ${approver} for \`${proposal.id}\` (${proposal.issueType}). This request can no longer be actioned.`,
      },
    },
  ];
}

export function summaryBlocks(text: string): KnownBlock[] {
  return [{ type: "section", text: { type: "mrkdwn", text: text.slice(0, 3000) } }];
}
