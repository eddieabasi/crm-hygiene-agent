import { NextResponse } from "next/server";
import { setSessionCookie, verifyAdmin } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return url.origin;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export async function POST(request: Request) {
  const origin = requestOrigin(request);
  const ip = request.headers.get("x-forwarded-for") ?? "local";
  if (!rateLimit(`login:${ip}`, 10, 10 * 60_000)) {
    return NextResponse.redirect(new URL("/login?error=Too+many+attempts", origin), 303);
  }
  const form = await request.formData();
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/");
  const ok = await verifyAdmin(email, password);
  if (!ok) {
    return NextResponse.redirect(new URL("/login?error=Invalid+email+or+password", origin), 303);
  }
  await setSessionCookie(email);
  const destination = next.startsWith("/") ? next : "/";
  return NextResponse.redirect(new URL(destination, origin), 303);
}
