import { z } from "zod";
import type { AgentDeps } from "@/agents/deps";
import { withRetry } from "@/integrations/hubspot/retry";
import type { SearchFilter } from "@/integrations/hubspot/types";
import type { ObjectType } from "@/types/domain";

const objectType = z.enum(["contact", "company"]);

const filterSchema = z.object({
  property: z.string(),
  operator: z.enum(["EQ", "NEQ", "LT", "GT", "HAS_PROPERTY", "NOT_HAS_PROPERTY", "CONTAINS_TOKEN"]),
  value: z.string().optional(),
});

export const toolCatalog = {
  hubspot_search_companies: {
    description: "Search HubSpot companies with filters. Read-only. Returns a page of at most 100 companies.",
    sideEffect: "read" as const,
    timeoutMs: 20_000,
    input: z.object({ filters: z.array(filterSchema).optional(), properties: z.array(z.string()).optional(), limit: z.number().max(100).optional(), after: z.string().nullable().optional() }),
  },
  hubspot_search_contacts: {
    description: "Search HubSpot contacts with filters. Read-only. Returns a page of at most 100 contacts.",
    sideEffect: "read" as const,
    timeoutMs: 20_000,
    input: z.object({ filters: z.array(filterSchema).optional(), properties: z.array(z.string()).optional(), limit: z.number().max(100).optional(), after: z.string().nullable().optional() }),
  },
  hubspot_get_company: {
    description: "Read one company by ID.",
    sideEffect: "read" as const,
    timeoutMs: 15_000,
    input: z.object({ companyId: z.string() }),
  },
  hubspot_get_contact: {
    description: "Read one contact by ID.",
    sideEffect: "read" as const,
    timeoutMs: 15_000,
    input: z.object({ contactId: z.string() }),
  },
  hubspot_get_associations: {
    description: "Read company/contact associations for one record.",
    sideEffect: "read" as const,
    timeoutMs: 15_000,
    input: z.object({ objectType, objectId: z.string() }),
  },
  hubspot_get_properties_schema: {
    description: "Read the property schema for contacts or companies.",
    sideEffect: "read" as const,
    timeoutMs: 15_000,
    input: z.object({ objectType }),
  },
  hubspot_find_duplicates: {
    description: "Find records that share an email or domain with the given record.",
    sideEffect: "read" as const,
    timeoutMs: 20_000,
    input: z.object({ objectType, objectId: z.string() }),
  },
  hubspot_get_property_history: {
    description: "Read property history when the portal supports it. Returns available:false when it does not.",
    sideEffect: "read" as const,
    timeoutMs: 20_000,
    input: z.object({ objectType, objectId: z.string(), properties: z.array(z.string()) }),
  },
  hubspot_update_company: {
    description: "Update company properties. Write. Requires the action executor, an idempotency key, and expected before-values.",
    sideEffect: "write" as const,
    timeoutMs: 20_000,
    input: z.object({
      companyId: z.string(),
      properties: z.record(z.string(), z.string().nullable()),
      expectedBefore: z.record(z.string(), z.string().nullable()),
      idempotencyKey: z.string(),
      proposalId: z.string(),
    }),
  },
  hubspot_update_contact: {
    description: "Update contact properties. Write. Only the action executor may call this after policy approval.",
    sideEffect: "write" as const,
    timeoutMs: 20_000,
    input: z.object({
      contactId: z.string(),
      properties: z.record(z.string(), z.string().nullable()),
      expectedBefore: z.record(z.string(), z.string().nullable()),
      idempotencyKey: z.string(),
      proposalId: z.string(),
    }),
  },
  hubspot_associate: {
    description: "Associate a contact with a company. Write.",
    sideEffect: "write" as const,
    timeoutMs: 20_000,
    input: z.object({ contactId: z.string(), companyId: z.string(), idempotencyKey: z.string(), proposalId: z.string() }),
  },
  hubspot_create_task: {
    description: "Create a HubSpot task linked to a record. Write.",
    sideEffect: "write" as const,
    timeoutMs: 20_000,
    input: z.object({
      subject: z.string(),
      body: z.string(),
      objectType,
      objectId: z.string(),
      idempotencyKey: z.string(),
      proposalId: z.string(),
    }),
  },
  hubspot_merge: {
    description: "Merge two records. Disabled unless ALLOW_MERGE is true. Write.",
    sideEffect: "write" as const,
    timeoutMs: 20_000,
    input: z.object({
      objectType,
      primaryId: z.string(),
      mergeId: z.string(),
      idempotencyKey: z.string(),
      proposalId: z.string(),
    }),
  },
};

export type ToolName = keyof typeof toolCatalog;

interface InvokeOptions {
  agent: string;
  allowWrites?: boolean;
  dryRun?: boolean;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Tool timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export async function invokeTool<T = unknown>(
  deps: AgentDeps,
  name: ToolName,
  rawInput: unknown,
  options: InvokeOptions,
): Promise<T> {
  const spec = toolCatalog[name];
  const input = spec.input.parse(rawInput);
  return deps.tracer.span(
    {
      name,
      kind: "tool",
      agent: options.agent,
      input,
      metadata: { sideEffect: spec.sideEffect, description: spec.description },
    },
    async () => {
      if (spec.sideEffect === "write" && options.dryRun) {
        return { status: "dry_run", before: {}, after: {}, hubspotRequestId: null } as T;
      }
      if (spec.sideEffect === "write" && !options.allowWrites) {
        throw new Error(`${name} is a write tool and can only be called by the action executor.`);
      }
      const attempt = await withRetry(() => withTimeout(dispatch(deps, name, input), spec.timeoutMs));
      return { ...(attempt.value as object), retries: attempt.retries } as T;
    },
  );
}

async function dispatch(deps: AgentDeps, name: ToolName, input: Record<string, unknown>) {
  const hubspot = deps.hubspot;
  switch (name) {
    case "hubspot_search_companies":
      return hubspot.search({
        objectType: "company",
        filters: input.filters as SearchFilter[] | undefined,
        properties: input.properties as string[] | undefined,
        limit: input.limit as number | undefined,
        after: (input.after as string | null | undefined) ?? null,
      });
    case "hubspot_search_contacts":
      return hubspot.search({
        objectType: "contact",
        filters: input.filters as SearchFilter[] | undefined,
        properties: input.properties as string[] | undefined,
        limit: input.limit as number | undefined,
        after: (input.after as string | null | undefined) ?? null,
      });
    case "hubspot_get_company":
      return { record: await hubspot.getRecord("company", String(input.companyId)) };
    case "hubspot_get_contact":
      return { record: await hubspot.getRecord("contact", String(input.contactId)) };
    case "hubspot_get_associations":
      return hubspot.getAssociations(input.objectType as ObjectType, String(input.objectId));
    case "hubspot_get_properties_schema":
      return { results: await hubspot.getPropertySchema(input.objectType as ObjectType) };
    case "hubspot_find_duplicates":
      return { results: await hubspot.findDuplicates(input.objectType as ObjectType, String(input.objectId)) };
    case "hubspot_get_property_history":
      return hubspot.getPropertyHistory(input.objectType as ObjectType, String(input.objectId), input.properties as string[]);
    case "hubspot_update_company":
      return hubspot.updateProperties("company", String(input.companyId), input.properties as Record<string, string | null>);
    case "hubspot_update_contact":
      return hubspot.updateProperties("contact", String(input.contactId), input.properties as Record<string, string | null>);
    case "hubspot_associate":
      return hubspot.associate(String(input.contactId), String(input.companyId));
    case "hubspot_create_task":
      return hubspot.createTask({
        subject: String(input.subject),
        body: String(input.body),
        objectType: input.objectType as ObjectType,
        objectId: String(input.objectId),
      });
    case "hubspot_merge":
      if (!deps.settings.allowMerge) {
        return { status: "failed", before: {}, after: {}, hubspotRequestId: null, error: "merge disabled" };
      }
      return hubspot.merge(input.objectType as ObjectType, String(input.primaryId), String(input.mergeId));
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}
