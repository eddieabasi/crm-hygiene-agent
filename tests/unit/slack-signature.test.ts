import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifySlackSignature } from "@/lib/security";

const secret = "slack-secret";
const body = "payload=%7B%7D";
const timestamp = "1700000000";

function sign(ts = timestamp) {
  return `v0=${createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex")}`;
}

describe("slack signatures", () => {
  it("accepts a fresh valid signature", async () => {
    expect((await verifySlackSignature({
      signingSecret: secret,
      timestamp,
      signature: sign(),
      rawBody: body,
      nowMs: Number(timestamp) * 1000,
    })).ok).toBe(true);
  });

  it("rejects a stale timestamp and a bad signature", async () => {
    expect(await verifySlackSignature({
      signingSecret: secret,
      timestamp,
      signature: sign(),
      rawBody: body,
      nowMs: Number(timestamp) * 1000 + 10 * 60_000,
    })).toEqual({ ok: false, reason: "stale_timestamp" });
    expect((await verifySlackSignature({
      signingSecret: secret,
      timestamp,
      signature: "v0=deadbeef",
      rawBody: body,
      nowMs: Number(timestamp) * 1000,
    })).ok).toBe(false);
  });
});
