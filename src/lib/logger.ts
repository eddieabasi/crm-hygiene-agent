import pino from "pino";
import { getEnv } from "@/lib/env";

function level(): string {
  if (process.env.NODE_ENV === "test") return "silent";
  return process.env.LOG_LEVEL ?? getEnv().LOG_LEVEL;
}

export const logger = pino({
  level: level(),
  base: { service: "crm-hygiene-agent" },
  redact: {
    paths: [
      "req.headers.authorization",
      "headers.authorization",
      "authorization",
      "*.accessToken",
      "*.apiKey",
      "*.secret",
      "*.password",
      "*.token",
    ],
    censor: "[redacted]",
  },
});

export function logWithRun(runId: string, traceId?: string) {
  return logger.child({ runId, traceId });
}
