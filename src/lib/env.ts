import { z } from "zod";

const emptyToUndefined = (value: unknown) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
};

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_BASE_URL: z.string().default("http://localhost:3000"),
  AUTH_SECRET: z.string().optional(),
  ADMIN_EMAIL: z.string().optional(),
  ADMIN_PASSWORD_HASH: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  LLM_PROVIDER: z.string().default("xai"),
  XAI_API_KEY: z.string().optional(),
  XAI_BASE_URL: z.string().default("https://api.x.ai/v1"),
  LLM_MODEL: z.string().default("grok-4.7"),
  HUBSPOT_ACCESS_TOKEN: z.string().optional(),
  HUBSPOT_PORTAL_ID: z.string().optional(),
  NOTION_API_KEY: z.string().optional(),
  NOTION_PARENT_PAGE_ID: z.string().optional(),
  NOTION_AUDIT_DB_ID: z.string().optional(),
  NOTION_PROPOSALS_DB_ID: z.string().optional(),
  NOTION_EVIDENCE_DB_ID: z.string().optional(),
  SLACK_BOT_TOKEN: z.string().optional(),
  SLACK_SIGNING_SECRET: z.string().optional(),
  SLACK_CHANNEL_ID: z.string().optional(),
  SLACK_APPROVER_USER_IDS: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_REPLY_TO: z.string().optional(),
  EMAIL_NOTIFY_TO: z.string().optional(),
  DRY_RUN: z.enum(["true", "false"]).default("true"),
  AUTOMATION_KILL_SWITCH: z.enum(["true", "false"]).default("false"),
  AUTO_EXECUTE_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.9),
  ALLOW_MERGE: z.enum(["true", "false"]).default("false"),
  APPROVAL_EXPIRY_DAYS: z.coerce.number().int().positive().default(7),
  CRON_SECRET: z.string().optional(),
  INTERNAL_JOB_SECRET: z.string().optional(),
  TRACE_PII_MODE: z.enum(["masked", "full"]).default("masked"),
  LANGSMITH_API_KEY: z.string().optional(),
  LANGSMITH_PROJECT: z.string().default("crm-hygiene-agent"),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
  INTEGRATION_MODE: z.enum(["live", "mock"]).default("mock"),
  LOG_LEVEL: z.string().default("info"),
});

export type AppEnv = z.infer<typeof schema>;

let cached: AppEnv | null = null;

function readRaw(): Record<string, string | undefined> {
  const source = process.env;
  const keys = Object.keys(schema.shape) as Array<keyof AppEnv>;
  const raw: Record<string, string | undefined> = {};
  for (const key of keys) {
    raw[key] = emptyToUndefined(source[key]) as string | undefined;
  }
  return raw;
}

export function getEnv(): AppEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(readRaw());
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join(".") || "env").join(", ");
    throw new Error(`Invalid environment: ${names}`);
  }
  cached = parsed.data;
  return cached;
}

export function resetEnvCache(): void {
  cached = null;
}

const LIVE_SECRET_NAMES = [
  "AUTH_SECRET",
  "ADMIN_EMAIL",
  "ADMIN_PASSWORD_HASH",
  "DATABASE_URL",
  "XAI_API_KEY",
  "HUBSPOT_ACCESS_TOKEN",
] as const;

export function missingLiveSecrets(): string[] {
  const env = getEnv();
  return LIVE_SECRET_NAMES.filter((name) => !env[name]);
}

export function assertLiveSecrets(operation: string): void {
  const env = getEnv();
  if (env.INTEGRATION_MODE !== "live") return;
  const missing = missingLiveSecrets();
  if (missing.length > 0) {
    throw new Error(`Missing environment variables for ${operation}: ${missing.join(", ")}`);
  }
}

export function splitList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function integrationFlags(env: AppEnv = getEnv()) {
  const live = env.INTEGRATION_MODE === "live";
  return {
    mode: env.INTEGRATION_MODE,
    hubspot: live && env.HUBSPOT_ACCESS_TOKEN ? "live" : "mock",
    notion: live && env.NOTION_API_KEY ? "live" : "mock",
    slack: live && env.SLACK_BOT_TOKEN ? "live" : "mock",
    email: live && env.RESEND_API_KEY ? "live" : "mock",
    llm: live && env.XAI_API_KEY ? "live" : "mock",
    database: env.DATABASE_URL ? "postgres" : "memory",
  } as const;
}
