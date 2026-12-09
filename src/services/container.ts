import type { AgentDeps } from "@/agents/deps";
import { createRun, executeRun } from "@/services/run-service";
import { MockEmailClient, LiveEmailClient } from "@/integrations/email/client";
import { LiveHubSpotClient } from "@/integrations/hubspot/live-client";
import { MockHubSpotClient } from "@/integrations/hubspot/mock-client";
import type { LLMProvider } from "@/integrations/llm/provider";
import { dataOf, MockLLMProvider, taskOf } from "@/integrations/llm/mock";
import { XaiProvider } from "@/integrations/llm/xai";
import { LiveNotionClient, MockNotionClient, type NotionClient } from "@/integrations/notion/client";
import { LiveSlackClient, MockSlackClient } from "@/integrations/slack/client";
import { getEnv, integrationFlags } from "@/lib/env";
import { Tracer } from "@/tracing/tracer";
import type { CrmStore } from "@/db/store";
import { loadSettings } from "@/settings/load";
import type { Run } from "@/types/domain";

export function mockLlm(): LLMProvider {
  return new MockLLMProvider((user) => {
    const task = taskOf(user);
    if (task === "scan") {
      const data = dataOf<{ count: number }>(user);
      return { summary: `Detectors produced ${data.count} findings. Values came from the CRM, not from the model.` };
    }
    if (task === "research") {
      const data = dataOf<{ findings: Array<{ findingId: string; evidenceIds: string[] }> }>(user);
      return {
        summaries: data.findings.map((finding) => ({
          findingId: finding.findingId,
          evidenceIds: finding.evidenceIds,
          reasoningSummary: `Reviewed finding ${finding.findingId}. Evidence cited: ${finding.evidenceIds.join(", ")}.`,
        })),
      };
    }
    if (task === "decision" || task === "decision-retry") {
      const data = dataOf<{ candidates: Array<{ findingId: string; confidence: number; evidenceIds: string[]; actionType: string }> }>(user);
      return {
        items: data.candidates.map((candidate) => ({
          findingId: candidate.findingId,
          accept: true,
          confidence: candidate.confidence,
          evidenceIds: candidate.evidenceIds,
          reasoningSummary: `Accepted ${candidate.actionType} for ${candidate.findingId}. Evidence cited: ${candidate.evidenceIds.join(", ")}. The before and after values were not modified.`,
        })),
      };
    }
    throw new Error(`Mock LLM has no handler for ${task || "unknown task"}`);
  });
}

export async function buildDeps(store: CrmStore, run?: Pick<Run, "id" | "traceId" | "dryRun">): Promise<AgentDeps> {
  const env = getEnv();
  const flags = integrationFlags(env);
  const settings = await loadSettings(store);
  const hubspot = flags.hubspot === "live" && env.HUBSPOT_ACCESS_TOKEN ? new LiveHubSpotClient(env.HUBSPOT_ACCESS_TOKEN) : new MockHubSpotClient();
  const notion: NotionClient =
    flags.notion === "live" && env.NOTION_API_KEY && env.NOTION_AUDIT_DB_ID && env.NOTION_PROPOSALS_DB_ID && env.NOTION_EVIDENCE_DB_ID
      ? new LiveNotionClient(
          new (await import("@notionhq/client")).Client({ auth: env.NOTION_API_KEY }) as unknown as ConstructorParameters<typeof LiveNotionClient>[0],
          { audit: env.NOTION_AUDIT_DB_ID, proposals: env.NOTION_PROPOSALS_DB_ID, evidence: env.NOTION_EVIDENCE_DB_ID },
        )
      : new MockNotionClient();
  const slack = flags.slack === "live" && env.SLACK_BOT_TOKEN ? new LiveSlackClient(env.SLACK_BOT_TOKEN) : new MockSlackClient();
  const email =
    flags.email === "live" && env.RESEND_API_KEY && env.EMAIL_FROM
      ? new LiveEmailClient(env.RESEND_API_KEY, env.EMAIL_FROM)
      : new MockEmailClient();
  const llm =
    flags.llm === "live" && env.XAI_API_KEY
      ? new XaiProvider({ apiKey: env.XAI_API_KEY, baseURL: env.XAI_BASE_URL, model: env.LLM_MODEL })
      : mockLlm();
  const tracer = new Tracer(store, {
    runId: run?.id ?? "system",
    traceId: run?.traceId ?? "system",
    piiMode: env.TRACE_PII_MODE,
  });
  return {
    store,
    hubspot,
    notion,
    slack,
    email,
    llm,
    tracer,
    settings,
    appBaseUrl: env.APP_BASE_URL,
    dryRun: run ? run.dryRun || settings.dryRun : settings.dryRun,
  };
}

export async function startAndExecute(
  store: CrmStore,
  input: { trigger: Run["trigger"]; startedBy: string | null; dryRun?: boolean; scope?: Run["scope"] },
): Promise<Run> {
  const seeded = await buildDeps(store);
  const run = await createRun(seeded, input);
  const deps = await buildDeps(store, run);
  return executeRun(deps, run.id);
}
