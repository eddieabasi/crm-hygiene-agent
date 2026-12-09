import { Client } from "@hubspot/api-client";
import { AssociationSpecAssociationCategoryEnum } from "@hubspot/api-client/lib/codegen/crm/associations/v4/models/AssociationSpec.js";
import { FilterOperatorEnum } from "@hubspot/api-client/lib/codegen/crm/contacts/models/Filter.js";
import {
  HubSpotHttpError,
  type HubSpotClient,
  type PropertyHistoryEntry,
  type SearchFilter,
  type SearchInput,
  type WriteResult,
} from "@/integrations/hubspot/types";
import { IntervalLimiter, retryAfterMs, withRetry } from "@/integrations/hubspot/retry";
import type { HubSpotRecord, ObjectType } from "@/types/domain";

const CONTACT_COMPANY_TYPE_ID = 279;
const CONTACT_PRIMARY_COMPANY_TYPE_ID = 1;

const DEFAULT_CONTACT_PROPS = [
  "email",
  "firstname",
  "lastname",
  "phone",
  "company",
  "lifecyclestage",
  "hubspot_owner_id",
  "country",
  "state",
  "city",
  "hs_lastmodifieddate",
  "notes_last_contacted",
  "createdate",
];

const DEFAULT_COMPANY_PROPS = [
  "name",
  "domain",
  "website",
  "phone",
  "lifecyclestage",
  "hubspot_owner_id",
  "country",
  "state",
  "city",
  "hs_lastmodifieddate",
  "notes_last_contacted",
  "createdate",
];

function asRecord(objectType: ObjectType, raw: {
  id: string;
  properties?: { [key: string]: string | null };
  updatedAt?: Date;
}): HubSpotRecord {
  return {
    id: raw.id,
    objectType,
    properties: raw.properties ?? {},
    associations: { companies: [], contacts: [] },
    updatedAt: raw.properties?.hs_lastmodifieddate ?? raw.updatedAt?.toISOString() ?? null,
  };
}

function mapOperator(operator: SearchFilter["operator"]): FilterOperatorEnum {
  return FilterOperatorEnum[operator === "EQ" ? "Eq" : operator === "NEQ" ? "Neq" : operator === "LT" ? "Lt" : operator === "GT" ? "Gt" : operator === "HAS_PROPERTY" ? "HasProperty" : operator === "NOT_HAS_PROPERTY" ? "NotHasProperty" : "ContainsToken"];
}

export class LiveHubSpotClient implements HubSpotClient {
  readonly mode = "live" as const;
  private generalLimiter = new IntervalLimiter(120);
  private searchLimiter = new IntervalLimiter(250);
  private client: Client;

  constructor(token: string) {
    this.client = new Client({ accessToken: token });
  }

  private async call<T>(kind: "search" | "general", fn: () => Promise<T>): Promise<T> {
    const limiter = kind === "search" ? this.searchLimiter : this.generalLimiter;
    const result = await withRetry(() =>
      limiter.schedule(async () => {
        try {
          return await fn();
        } catch (error) {
          throw this.wrap(error);
        }
      }),
    );
    return result.value;
  }

  private wrap(error: unknown): Error {
    if (error instanceof HubSpotHttpError) return error;
    if (typeof error === "object" && error && "code" in error) {
      const code = (error as { code?: number }).code ?? 500;
      const headers = (error as { headers?: { [key: string]: string } }).headers;
      const body = (error as { body?: { message?: string; requestId?: string } }).body;
      return new HubSpotHttpError(
        body?.message ?? (error instanceof Error ? error.message : "HubSpot request failed"),
        code,
        retryAfterMs(headers),
        body?.requestId ?? null,
      );
    }
    return error instanceof Error ? error : new Error(String(error));
  }

  async search(input: SearchInput) {
    const properties = input.properties ?? (input.objectType === "contact" ? DEFAULT_CONTACT_PROPS : DEFAULT_COMPANY_PROPS);
    const api = input.objectType === "contact" ? this.client.crm.contacts.searchApi : this.client.crm.companies.searchApi;
    const response = await this.call("search", () =>
      api.doSearch({
        filterGroups: input.filters?.length
          ? [{ filters: input.filters.map((filter) => ({ propertyName: filter.property, operator: mapOperator(filter.operator), value: filter.value })) }]
          : [],
        properties,
        limit: Math.min(input.limit ?? 100, 100),
        after: input.after ?? undefined,
        sorts: ["hs_lastmodifieddate"],
      }),
    );
    const results = await Promise.all(
      response.results.map(async (item) => {
        const record = asRecord(input.objectType, item);
        record.associations = await this.getAssociations(input.objectType, record.id);
        return record;
      }),
    );
    return { results, nextAfter: response.paging?.next?.after ?? null };
  }

  async getRecord(objectType: ObjectType, id: string, properties?: string[]) {
    const props = properties ?? (objectType === "contact" ? DEFAULT_CONTACT_PROPS : DEFAULT_COMPANY_PROPS);
    const api = objectType === "contact" ? this.client.crm.contacts.basicApi : this.client.crm.companies.basicApi;
    try {
      const raw = await this.call("general", () => api.getById(id, props));
      const record = asRecord(objectType, raw);
      record.associations = await this.getAssociations(objectType, id);
      return record;
    } catch (error) {
      if (error instanceof HubSpotHttpError && error.status === 404) return null;
      throw error;
    }
  }

  async getAssociations(objectType: ObjectType, id: string) {
    const toType = objectType === "contact" ? "companies" : "contacts";
    const page = await this.call("general", () =>
      this.client.crm.associations.v4.basicApi.getPage(objectType === "contact" ? "contacts" : "companies", id, toType),
    );
    const ids = page.results.map((item) => String(item.toObjectId));
    return objectType === "contact" ? { companies: ids, contacts: [] } : { companies: [], contacts: ids };
  }

  async getPropertySchema(objectType: ObjectType) {
    const response = await this.call("general", () => this.client.crm.properties.coreApi.getAll(objectType === "contact" ? "contacts" : "companies"));
    return response.results.map((property) => ({
      name: property.name,
      label: property.label,
      type: property.type,
      objectType,
    }));
  }

  async getPropertyHistory(objectType: ObjectType, id: string, properties: string[]) {
    const api = objectType === "contact" ? this.client.crm.contacts.basicApi : this.client.crm.companies.basicApi;
    try {
      const raw = await this.call("general", () => api.getById(id, properties, properties));
      const historySource = (raw as { propertiesWithHistory?: Record<string, Array<{ value?: string; timestamp?: Date | string; sourceType?: string }>> }).propertiesWithHistory ?? {};
      const history: Record<string, PropertyHistoryEntry[]> = {};
      for (const property of properties) {
        history[property] = (historySource[property] ?? []).map((entry) => ({
          value: entry.value ?? null,
          timestamp: entry.timestamp instanceof Date ? entry.timestamp.toISOString() : String(entry.timestamp ?? ""),
          source: entry.sourceType ?? "hubspot",
        }));
      }
      return { available: true, history };
    } catch (error) {
      return {
        available: false,
        history: {},
        note: error instanceof Error ? error.message : "Property history is unavailable.",
      };
    }
  }

  async findDuplicates(objectType: ObjectType, id: string) {
    const record = await this.getRecord(objectType, id);
    if (!record) return [];
    if (objectType === "contact" && record.properties.email) {
      const found = await this.search({
        objectType,
        filters: [{ property: "email", operator: "EQ", value: record.properties.email }],
        limit: 10,
      });
      return found.results.filter((item) => item.id !== id);
    }
    if (objectType === "company" && record.properties.domain) {
      const found = await this.search({
        objectType,
        filters: [{ property: "domain", operator: "EQ", value: record.properties.domain }],
        limit: 10,
      });
      return found.results.filter((item) => item.id !== id);
    }
    return [];
  }

  async updateProperties(objectType: ObjectType, id: string, properties: Record<string, string | null>): Promise<WriteResult> {
    const current = await this.getRecord(objectType, id);
    const before: Record<string, string | null> = {};
    for (const key of Object.keys(properties)) before[key] = current?.properties[key] ?? null;
    const payload: Record<string, string> = {};
    for (const [key, value] of Object.entries(properties)) payload[key] = value ?? "";
    const api = objectType === "contact" ? this.client.crm.contacts.basicApi : this.client.crm.companies.basicApi;
    const updated = await this.call("general", () => api.update(id, { properties: payload }));
    return {
      status: "executed",
      before,
      after: properties,
      hubspotRequestId: (updated as { id?: string }).id ?? null,
    };
  }

  async associate(contactId: string, companyId: string): Promise<WriteResult> {
    await this.call("general", () =>
      this.client.crm.associations.v4.basicApi.create("contacts", contactId, "companies", companyId, [
        {
          associationCategory: AssociationSpecAssociationCategoryEnum.HubspotDefined,
          associationTypeId: CONTACT_COMPANY_TYPE_ID,
        },
        {
          associationCategory: AssociationSpecAssociationCategoryEnum.HubspotDefined,
          associationTypeId: CONTACT_PRIMARY_COMPANY_TYPE_ID,
        },
      ]),
    );
    return {
      status: "executed",
      before: { associatedcompanyid: null },
      after: { associatedcompanyid: companyId },
      hubspotRequestId: null,
    };
  }

  async createTask(input: { subject: string; body: string; objectType: ObjectType; objectId: string }): Promise<WriteResult> {
    const created = await this.call("general", () =>
      this.client.crm.objects.tasks.basicApi.create({
        properties: {
          hs_task_subject: input.subject,
          hs_task_body: input.body,
          hs_timestamp: new Date().toISOString(),
          hs_task_status: "NOT_STARTED",
          hs_task_priority: "MEDIUM",
        },
        associations: [
          {
            to: { id: input.objectId },
            types: [
              {
                associationCategory: AssociationSpecAssociationCategoryEnum.HubspotDefined,
                associationTypeId: input.objectType === "contact" ? 204 : 192,
              },
            ],
          },
        ],
      }),
    );
    return { status: "executed", before: {}, after: { subject: input.subject }, hubspotRequestId: created.id };
  }

  async merge(objectType: ObjectType, primaryId: string, mergeId: string): Promise<WriteResult> {
    const api = objectType === "contact" ? this.client.crm.contacts.basicApi : this.client.crm.companies.basicApi;
    const merged = await this.call("general", () => api.merge({ primaryObjectId: primaryId, objectIdToMerge: mergeId }));
    return { status: "executed", before: { objectIdToMerge: mergeId }, after: { primaryObjectId: primaryId }, hubspotRequestId: merged.id };
  }
}

export const HUBSPOT_SCOPES = [
  "crm.objects.contacts.read",
  "crm.objects.contacts.write",
  "crm.objects.companies.read",
  "crm.objects.companies.write",
  "crm.objects.owners.read",
  "crm.schemas.contacts.read",
  "crm.schemas.companies.read",
  "crm.objects.tasks.write",
];
