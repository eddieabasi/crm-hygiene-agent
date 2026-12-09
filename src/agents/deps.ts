import type { CrmStore } from "@/db/store";
import type { EmailClient } from "@/integrations/email/client";
import type { HubSpotClient } from "@/integrations/hubspot/types";
import type { LLMProvider } from "@/integrations/llm/provider";
import type { NotionClient } from "@/integrations/notion/client";
import type { SlackClient } from "@/integrations/slack/client";
import type { Tracer } from "@/tracing/tracer";
import type { HygieneSettings } from "@/types/domain";

export interface AgentDeps {
  store: CrmStore;
  hubspot: HubSpotClient;
  notion: NotionClient;
  slack: SlackClient;
  email: EmailClient;
  llm: LLMProvider;
  tracer: Tracer;
  settings: HygieneSettings;
  appBaseUrl: string;
  dryRun: boolean;
}
