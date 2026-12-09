export const SESSION_COOKIE = "cha_session";

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function base64UrlToString(value: string): string {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}

function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return diff === 0;
}

async function hmac(secret: string, data: string, encoding: "base64url" | "hex"): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  if (encoding === "hex") return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return bytesToBase64Url(signature);
}

export interface SessionPayload {
  email: string;
  exp: number;
}

export async function sealPayload(payload: unknown, secret: string): Promise<string> {
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  return `${body}.${await hmac(secret, body, "base64url")}`;
}

export async function openPayload<T>(token: string, secret: string): Promise<T | null> {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra) return null;
  const expected = await hmac(secret, body, "base64url");
  if (!safeEqual(signature, expected)) return null;
  try {
    return JSON.parse(base64UrlToString(body)) as T;
  } catch {
    return null;
  }
}

export async function createSessionToken(email: string, secret: string, ttlMs = 7 * 86_400_000): Promise<string> {
  const payload: SessionPayload = { email, exp: Date.now() + ttlMs };
  return sealPayload(payload, secret);
}

export async function readSessionToken(token: string | undefined, secret: string): Promise<SessionPayload | null> {
  if (!token) return null;
  const payload = await openPayload<SessionPayload>(token, secret);
  if (!payload || typeof payload.email !== "string" || typeof payload.exp !== "number") return null;
  if (payload.exp < Date.now()) return null;
  return payload;
}

export interface EmailActionToken {
  proposalId: string;
  exp: number;
  nonce: string;
}

export async function createEmailActionToken(
  proposalId: string,
  secret: string,
  ttlMs: number,
): Promise<EmailActionToken & { token: string }> {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const payload: EmailActionToken = {
    proposalId,
    exp: Date.now() + ttlMs,
    nonce: bytesToBase64Url(bytes),
  };
  return { ...payload, token: await sealPayload(payload, secret) };
}

export async function readEmailActionToken(token: string, secret: string, now = Date.now()): Promise<EmailActionToken | null> {
  const payload = await openPayload<EmailActionToken>(token, secret);
  if (!payload) return null;
  if (typeof payload.proposalId !== "string" || typeof payload.nonce !== "string") return null;
  if (typeof payload.exp !== "number" || payload.exp < now) return null;
  return payload;
}

export async function verifySlackSignature(input: {
  signingSecret: string;
  timestamp: string | null;
  signature: string | null;
  rawBody: string;
  nowMs?: number;
  toleranceSeconds?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { signingSecret, timestamp, signature, rawBody } = input;
  if (!timestamp || !signature) return { ok: false, reason: "missing_signature" };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: "bad_timestamp" };
  const nowSeconds = (input.nowMs ?? Date.now()) / 1000;
  if (Math.abs(nowSeconds - ts) > (input.toleranceSeconds ?? 60 * 5)) {
    return { ok: false, reason: "stale_timestamp" };
  }
  const expected = `v0=${await hmac(signingSecret, `v0:${timestamp}:${rawBody}`, "hex")}`;
  if (!safeEqual(expected, signature)) return { ok: false, reason: "bad_signature" };
  return { ok: true };
}

export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}
