import { NextResponse } from "next/server";
import { setSessionCookie, verifyAdmin } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for") ?? "local";
  if (!rateLimit(`login:${ip}`, 10, 10 * 60_000)) {
    return NextResponse.redirect(new URL("/login?error=Too+many+attempts", getEnv().APP_BASE_URL), 303);
  }
  const form = await request.formData();
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/");
  const ok = await verifyAdmin(email, password);
  if (!ok) {
    return NextResponse.redirect(new URL("/login?error=Invalid+email+or+password", getEnv().APP_BASE_URL), 303);
  }
  await setSessionCookie(email);
  const destination = next.startsWith("/") ? next : "/";
  return NextResponse.redirect(new URL(destination, getEnv().APP_BASE_URL), 303);
}
