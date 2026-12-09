import { decideProposal } from "@/services/approval-service";
import type { AgentDeps } from "@/agents/deps";
import { newId, sha256 } from "@/lib/ids";
import { verifySlackSignature } from "@/lib/security";

export interface SlackInteractionResult {
  status: number;
  body: Record<string, unknown>;
}

export async function handleSlackInteraction(
  deps: AgentDeps,
  input: { rawBody: string; timestamp: string | null; signature: string | null; signingSecret: string; nowMs?: number },
): Promise<SlackInteractionResult> {
  const verified = await verifySlackSignature({
    signingSecret: input.signingSecret,
    timestamp: input.timestamp,
    signature: input.signature,
    rawBody: input.rawBody,
    nowMs: input.nowMs,
  });
  if (!verified.ok) return { status: 401, body: { error: { code: "unauthorized", message: verified.reason } } };

  const params = new URLSearchParams(input.rawBody);
  const rawPayload = params.get("payload");
  if (!rawPayload) return { status: 400, body: { error: { code: "invalid_request", message: "Missing payload" } } };
  const payload = JSON.parse(rawPayload) as {
    user?: { id?: string };
    actions?: Array<{ action_id?: string; value?: string; action_ts?: string }>;
    message?: { ts?: string };
    channel?: { id?: string };
  };
  const action = payload.actions?.[0];
  const externalId = action?.action_ts || sha256(input.rawBody);
  const fresh = await deps.store.insertWebhookEvent({
    id: newId(),
    source: "slack",
    externalId,
    payloadHash: sha256(input.rawBody),
    receivedAt: new Date().toISOString(),
  });
  if (!fresh) return { status: 200, body: { ok: true, duplicate: true } };

  const userId = payload.user?.id ?? "";
  if (!deps.settings.slackApproverUserIds.includes(userId)) {
    return { status: 403, body: { error: { code: "forbidden", message: "Slack user is not an approver" } } };
  }
  const decision = action?.action_id === "approve_proposal" ? "approve" : action?.action_id === "reject_proposal" ? "reject" : null;
  if (!decision || !action?.value) return { status: 200, body: { ok: true, ignored: true } };

  const result = await decideProposal(deps, {
    proposalId: action.value,
    decision,
    approver: userId,
    channel: "slack",
  });
  return { status: 200, body: { ok: true, ignored: result.ignored, proposalId: action.value, decision } };
}
