import { handleSlackInteraction } from "@/integrations/slack/interactions";
import { buildDeps } from "@/services/container";
import { getStore } from "@/db";
import { getEnv } from "@/lib/env";
import { json } from "@/lib/http";

export async function POST(request: Request) {
  const env = getEnv();
  if (!env.SLACK_SIGNING_SECRET) {
    return json({ error: { code: "not_configured", message: "Missing environment variables: SLACK_SIGNING_SECRET" } }, 503);
  }
  const rawBody = await request.text();
  const store = await getStore();
  const deps = await buildDeps(store);
  const result = await handleSlackInteraction(deps, {
    rawBody,
    timestamp: request.headers.get("x-slack-request-timestamp"),
    signature: request.headers.get("x-slack-signature"),
    signingSecret: env.SLACK_SIGNING_SECRET,
  });
  return json(result.body, result.status);
}
