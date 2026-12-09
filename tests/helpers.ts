import { MemorySaver } from "@langchain/langgraph";
import type { AgentDeps } from "@/agents/deps";
import { buildCandidate } from "@/agents/candidates";
import { MockEmailClient } from "@/integrations/email/client";
import { MockHubSpotClient } from "@/integrations/hubspot/mock-client";
import { mockLlm } from "@/services/container";
import { MockNotionClient } from "@/integrations/notion/client";
import { MockSlackClient } from "@/integrations/slack/client";
import { createMemoryStore } from "@/db/memory-store";
import { mergeSettings } from "@/settings/load";
import { Tracer } from "@/tracing/tracer";
import { createRun, executeRun, resumeRun } from "@/services/run-service";
import type { HygieneSettings } from "@/types/domain";

export function testSettings(patch: Partial<HygieneSettings> = {}): HygieneSettings {
  const settings = mergeSettings(null, {
    NODE_ENV: "test",
    APP_BASE_URL: "http://localhost:3000",
    LLM_PROVIDER: "xai",
    XAI_BASE_URL: "https://api.x.ai/v1",
    LLM_MODEL: "grok-4.7",
    DRY_RUN: "false",
    AUTOMATION_KILL_SWITCH: "false",
    AUTO_EXECUTE_MIN_CONFIDENCE: 0.9,
    ALLOW_MERGE: "false",
    APPROVAL_EXPIRY_DAYS: 7,
    TRACE_PII_MODE: "masked",
    LANGSMITH_PROJECT: "crm-hygiene-agent",
    INTEGRATION_MODE: "mock",
    LOG_LEVEL: "silent",
  });
  return { ...settings, dryRun: false, ...patch };
}

export async function makeHarness(options?: { dryRun?: boolean; settings?: Partial<HygieneSettings> }) {
  const store = createMemoryStore();
  const hubspot = new MockHubSpotClient();
  const settings = testSettings({ dryRun: options?.dryRun ?? true, ...(options?.settings ?? {}) });
  const base: AgentDeps = {
    store,
    hubspot,
    notion: new MockNotionClient(),
    slack: new MockSlackClient(),
    email: new MockEmailClient(),
    llm: mockLlm(),
    tracer: new Tracer(store, { runId: "pending", traceId: "pending", piiMode: "masked" }),
    settings,
    appBaseUrl: "http://localhost:3000",
    dryRun: settings.dryRun,
  };
  const checkpointer = new MemorySaver();
  const run = await createRun(base, {
    trigger: "manual",
    startedBy: "test",
    dryRun: settings.dryRun,
  });
  const deps: AgentDeps = {
    ...base,
    tracer: new Tracer(store, { runId: run.id, traceId: run.traceId, piiMode: "masked" }),
    dryRun: run.dryRun || settings.dryRun,
  };
  return { store, hubspot, deps, run, checkpointer, notion: base.notion as MockNotionClient, slack: base.slack as MockSlackClient, email: base.email as MockEmailClient };
}

export async function runGraph(options?: { dryRun?: boolean; settings?: Partial<HygieneSettings> }) {
  const harness = await makeHarness(options);
  const finished = await executeRun(harness.deps, harness.run.id, { checkpointer: harness.checkpointer });
  return { ...harness, finished };
}

export { buildCandidate, executeRun, resumeRun };
