import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth";
import { getEnv } from "@/lib/env";

export async function POST() {
  await clearSessionCookie();
  return NextResponse.redirect(new URL("/login", getEnv().APP_BASE_URL), 303);
}
