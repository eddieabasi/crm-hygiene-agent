import { NextResponse } from "next/server";
import { buildDeps } from "@/services/container";
import { decideProposal } from "@/services/approval-service";
import { getStore } from "@/db";
import { authSecret } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { newId, sha256 } from "@/lib/ids";
import { rateLimit } from "@/lib/rate-limit";
import { readEmailActionToken } from "@/lib/security";

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for") ?? "local";
  if (!rateLimit(`email-confirm:${ip}`, 20, 10 * 60_000)) {
    return NextResponse.redirect(new URL("/approvals/confirm?error=rate", getEnv().APP_BASE_URL), 303);
  }
  const form = await request.formData();
  const token = String(form.get("token") ?? "");
  const decision = form.get("decision") === "reject" ? "reject" : "approve";
  const payload = await readEmailActionToken(token, authSecret());
  const base = getEnv().APP_BASE_URL;
  if (!payload) return NextResponse.redirect(new URL("/approvals/confirm", base), 303);
  const store = await getStore();
  const fresh = await store.insertWebhookEvent({
    id: newId(),
    source: "email_token",
    externalId: payload.nonce,
    payloadHash: sha256(token),
    receivedAt: new Date().toISOString(),
  });
  if (!fresh) return NextResponse.redirect(new URL(`/approvals/${payload.proposalId}`, base), 303);
  const proposal = await store.getProposal(payload.proposalId);
  if (!proposal) return NextResponse.redirect(new URL("/approvals/confirm", base), 303);
  const run = await store.getRun(proposal.runId);
  const deps = await buildDeps(store, run ?? undefined);
  await decideProposal(deps, {
    proposalId: proposal.id,
    decision,
    approver: "email-link",
    channel: "email",
    comment: "Confirmed from signed email link",
  });
  return NextResponse.redirect(new URL(`/approvals/${proposal.id}`, base), 303);
}
