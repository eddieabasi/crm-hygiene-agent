import { render } from "@react-email/render";
import {
  ApprovalRequestEmail,
  DecisionResultEmail,
  FailureAlertEmail,
  RunSummaryEmail,
} from "@/emails/templates";
import type { BrandingSettings, Proposal, RunSummary } from "@/types/domain";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

type EmailKind =
  | { kind: "approval_request"; branding: BrandingSettings; proposal: Proposal; dashboardUrl: string }
  | { kind: "run_summary"; branding: BrandingSettings; summary: RunSummary; runId: string; traceUrl: string }
  | { kind: "decision"; branding: BrandingSettings; proposal: Proposal; decision: string; approver: string }
  | { kind: "failure"; branding: BrandingSettings; runId: string; message: string };

export function renderEmail(
  kind: "approval_request",
  props: { branding: BrandingSettings; proposal: Proposal; dashboardUrl: string },
): Promise<RenderedEmail>;
export function renderEmail(
  kind: "run_summary",
  props: { branding: BrandingSettings; summary: RunSummary; runId: string; traceUrl: string },
): Promise<RenderedEmail>;
export function renderEmail(
  kind: "decision",
  props: { branding: BrandingSettings; proposal: Proposal; decision: string; approver: string },
): Promise<RenderedEmail>;
export function renderEmail(
  kind: "failure",
  props: { branding: BrandingSettings; runId: string; message: string },
): Promise<RenderedEmail>;
export async function renderEmail(kind: EmailKind["kind"], props: Record<string, unknown>): Promise<RenderedEmail> {
  if (kind === "approval_request") {
    const input = props as { branding: BrandingSettings; proposal: Proposal; dashboardUrl: string };
    const node = ApprovalRequestEmail(input);
    return {
      subject: `Approval needed: ${input.proposal.issueType}`,
      html: await render(node),
      text: await render(node, { plainText: true }),
    };
  }
  if (kind === "run_summary") {
    const input = props as { branding: BrandingSettings; summary: RunSummary; runId: string; traceUrl: string };
    const node = RunSummaryEmail(input);
    return {
      subject: `CRM hygiene summary ${input.runId}`,
      html: await render(node),
      text: await render(node, { plainText: true }),
    };
  }
  if (kind === "decision") {
    const input = props as { branding: BrandingSettings; proposal: Proposal; decision: string; approver: string };
    const node = DecisionResultEmail(input);
    return {
      subject: `Decision recorded: ${input.decision}`,
      html: await render(node),
      text: await render(node, { plainText: true }),
    };
  }
  const input = props as { branding: BrandingSettings; runId: string; message: string };
  const node = FailureAlertEmail(input);
  return {
    subject: `CRM hygiene failure ${input.runId}`,
    html: await render(node),
    text: await render(node, { plainText: true }),
  };
}
