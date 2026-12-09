import { createElement, type ReactNode } from "react";
import { Body, Container, Head, Heading, Hr, Html, Link, Section, Text } from "@react-email/components";
import type { BrandingSettings, Proposal, RunSummary } from "@/types/domain";

function Shell(props: { branding: BrandingSettings; title: string; children: ReactNode }) {
  const color = props.branding.brandColor || "#b85c38";
  return createElement(
    Html,
    null,
    createElement(Head, null),
    createElement(
      Body,
      { style: { backgroundColor: "#f3efe6", fontFamily: "Georgia, serif", color: "#1f2421" } },
      createElement(
        Container,
        { style: { backgroundColor: "#fffdf8", padding: "28px", margin: "24px auto", maxWidth: "560px" } },
        props.branding.logoUrl
          ? createElement("img", { src: props.branding.logoUrl, alt: "Logo", width: "120", style: { marginBottom: "12px" } })
          : null,
        createElement(
          Text,
          { style: { color, fontSize: "13px", letterSpacing: "0.08em", textTransform: "uppercase" } },
          props.branding.senderName,
        ),
        createElement(Heading, { style: { fontSize: "24px", margin: "0 0 12px" } }, props.title),
        props.children,
        createElement(Hr, null),
        createElement(Text, { style: { color: "#5c6560", fontSize: "12px" } }, props.branding.footerText),
      ),
    ),
  );
}

export function ApprovalRequestEmail(props: { branding: BrandingSettings; proposal: Proposal; dashboardUrl: string }) {
  return Shell({
    branding: props.branding,
    title: "Approval needed",
    children: [
      createElement(Text, { key: "what" }, `${props.proposal.issueType} on ${props.proposal.objectType} ${props.proposal.objectIds.join(", ")}.`),
      createElement(
        Text,
        { key: "meta" },
        `Confidence ${props.proposal.confidence.toFixed(2)} · ${props.proposal.severity} severity · ${props.proposal.risk} risk`,
      ),
      createElement(Text, { key: "why" }, props.proposal.reasoningSummary),
      createElement(
        Section,
        { key: "diff" },
        props.proposal.changes.map((change) =>
          createElement(
            Text,
            { key: `${change.objectId}-${change.property}` },
            `${change.property}: ${change.before ?? "empty"} → ${change.after ?? "empty"}`,
          ),
        ),
      ),
      createElement(
        Text,
        { key: "note" },
        "Review and confirm the decision in the dashboard. Email links do not change CRM data until you submit the confirmation form.",
      ),
      createElement(Link, { key: "link", href: props.dashboardUrl }, "Open proposal"),
    ],
  });
}

export function RunSummaryEmail(props: { branding: BrandingSettings; summary: RunSummary; runId: string; traceUrl: string }) {
  return Shell({
    branding: props.branding,
    title: "Hygiene run summary",
    children: [
      createElement(Text, { key: "run" }, `Run ${props.runId}`),
      createElement(
        Text,
        { key: "counts" },
        `${props.summary.findings} findings · ${props.summary.dryRun} dry-run · ${props.summary.awaitingApproval} awaiting approval · ${props.summary.failed} failed · ${props.summary.blocked} blocked`,
      ),
      createElement(Link, { key: "link", href: props.traceUrl }, "View trace"),
    ],
  });
}

export function DecisionResultEmail(props: { branding: BrandingSettings; proposal: Proposal; decision: string; approver: string }) {
  return Shell({
    branding: props.branding,
    title: "Approval decision",
    children: createElement(
      Text,
      null,
      `${props.decision} by ${props.approver} for ${props.proposal.issueType} (${props.proposal.id}).`,
    ),
  });
}

export function FailureAlertEmail(props: { branding: BrandingSettings; runId: string; message: string }) {
  return Shell({
    branding: props.branding,
    title: "Hygiene run failed",
    children: [createElement(Text, { key: "run" }, `Run ${props.runId} failed.`), createElement(Text, { key: "msg" }, props.message)],
  });
}
