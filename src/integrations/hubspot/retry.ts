import { HubSpotHttpError } from "@/integrations/hubspot/types";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class IntervalLimiter {
  private nextAt = 0;
  private chain: Promise<void> = Promise.resolve();

  constructor(private minIntervalMs: number) {}

  schedule<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(async () => {
      const wait = Math.max(0, this.nextAt - Date.now());
      if (wait > 0) await sleep(wait);
      this.nextAt = Date.now() + this.minIntervalMs;
      return fn();
    });
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options?: { retries?: number; onRetry?: (attempt: number, error: unknown) => void },
): Promise<{ value: T; retries: number }> {
  const retries = options?.retries ?? 3;
  let last: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return { value: await fn(), retries: attempt };
    } catch (error) {
      last = error;
      const status = error instanceof HubSpotHttpError ? error.status : statusFromUnknown(error);
      const retryable = status === 429 || (typeof status === "number" && status >= 500);
      if (!retryable || attempt === retries) break;
      options?.onRetry?.(attempt + 1, error);
      const retryAfter = error instanceof HubSpotHttpError ? error.retryAfterMs : null;
      const backoff = retryAfter ?? Math.min(8_000, 400 * 2 ** attempt) + Math.floor(Math.random() * 200);
      await sleep(backoff);
    }
  }
  throw last;
}

function statusFromUnknown(error: unknown): number | undefined {
  if (typeof error === "object" && error && "code" in error && typeof error.code === "number") {
    return error.code;
  }
  if (typeof error === "object" && error && "status" in error && typeof error.status === "number") {
    return error.status;
  }
  return undefined;
}

export function retryAfterMs(headers: { [key: string]: string } | Headers | undefined): number | null {
  if (!headers) return null;
  const raw = headers instanceof Headers ? headers.get("retry-after") : headers["retry-after"] ?? headers["Retry-After"];
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return seconds * 1000;
  const date = Date.parse(raw);
  if (Number.isNaN(date)) return null;
  return Math.max(0, date - Date.now());
}
