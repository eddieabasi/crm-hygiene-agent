import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { createSessionToken, readSessionToken, SESSION_COOKIE } from "@/lib/security";

const DEV_EMAIL = "admin@localhost";
const DEV_PASSWORD_HASH = "$2b$08$vEYrJNW1WgnqwKSvUFnjE.xULWTZkC7oEE3yebwiQFWGp0OWjWR2a";

export function authSecret(): string {
  const env = getEnv();
  if (env.AUTH_SECRET) return env.AUTH_SECRET;
  if (env.NODE_ENV === "production" && env.INTEGRATION_MODE === "live") {
    throw new Error("Missing environment variables: AUTH_SECRET");
  }
  return "dev-only-insecure-secret";
}

export function devLoginEnabled(): boolean {
  const env = getEnv();
  return env.INTEGRATION_MODE === "mock" && !env.ADMIN_PASSWORD_HASH;
}

/** Email verifyAdmin accepts: ADMIN_EMAIL when set, otherwise the mock-mode default. */
export function adminLoginEmail(): string {
  const env = getEnv();
  return env.ADMIN_EMAIL || (devLoginEnabled() ? DEV_EMAIL : "");
}

export async function verifyAdmin(email: string, password: string): Promise<boolean> {
  const env = getEnv();
  const expectedEmail = adminLoginEmail();
  const hash = env.ADMIN_PASSWORD_HASH || (devLoginEnabled() ? DEV_PASSWORD_HASH : "");
  if (!expectedEmail || !hash || email !== expectedEmail) return false;
  return bcrypt.compare(password, hash);
}

export async function currentUser(): Promise<{ email: string } | null> {
  const jar = await cookies();
  const session = await readSessionToken(jar.get(SESSION_COOKIE)?.value, authSecret());
  return session ? { email: session.email } : null;
}

export async function requireUser(): Promise<{ email: string }> {
  const user = await currentUser();
  if (!user) throw new AppError(401, "unauthorized", "Authentication required");
  return user;
}

export async function setSessionCookie(email: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await createSessionToken(email, authSecret()), {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export const DEV_ADMIN_EMAIL = DEV_EMAIL;
export const DEV_ADMIN_PASSWORD = "dev-admin-password";
