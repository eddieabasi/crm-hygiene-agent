import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { AppError, errorMessage } from "@/lib/errors";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function fail(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return json(
      { error: { code: "invalid_request", message: "Request validation failed", details: error.issues.map((issue) => issue.path.join(".")) } },
      400,
    );
  }
  if (error instanceof AppError) {
    return json({ error: { code: error.code, message: error.message, details: error.details ?? null } }, error.status);
  }
  return json({ error: { code: "internal", message: errorMessage(error) } }, 500);
}

export async function readJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  const body = await request.json().catch(() => ({}));
  return schema.parse(body);
}

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("host");
  if (!host || new URL(origin).host !== host) {
    throw new AppError(403, "forbidden", "Cross-origin request rejected");
  }
}
