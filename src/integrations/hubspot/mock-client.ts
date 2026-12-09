import { fixtureRecords } from "@/integrations/hubspot/fixtures";
import { HubSpotHttpError, type HubSpotClient, type SearchInput, type WriteResult } from "@/integrations/hubspot/types";
import { normalizeDomain, prop } from "@/lib/text";
import type { HubSpotRecord, ObjectType } from "@/types/domain";

export interface MockWrite {
  op: string;
  input: unknown;
}

function matches(record: HubSpotRecord, input: SearchInput): boolean {
  for (const filter of input.filters ?? []) {
    const value = prop(record, filter.property);
    if (filter.operator === "HAS_PROPERTY" && !value) return false;
    if (filter.operator === "NOT_HAS_PROPERTY" && value) return false;
    if (filter.operator === "EQ" && value !== (filter.value ?? "")) return false;
    if (filter.operator === "NEQ" && value === (filter.value ?? "")) return false;
    if (filter.operator === "CONTAINS_TOKEN" && !value.toLowerCase().includes((filter.value ?? "").toLowerCase())) {
      return false;
    }
    if (filter.operator === "GT" || filter.operator === "LT") {
      const left = Date.parse(value);
      const right = Date.parse(filter.value ?? "");
      if (Number.isNaN(left) || Number.isNaN(right)) return false;
      if (filter.operator === "GT" && !(left > right)) return false;
      if (filter.operator === "LT" && !(left < right)) return false;
    }
  }
  return true;
}

export class MockHubSpotClient implements HubSpotClient {
  readonly mode = "mock" as const;
  readonly writes: MockWrite[] = [];
  failWrites = false;
  rateLimitRemaining = 0;
  private companies: HubSpotRecord[];
  private contacts: HubSpotRecord[];

  constructor(seed = fixtureRecords()) {
    this.companies = structuredClone(seed.companies);
    this.contacts = structuredClone(seed.contacts);
  }

  private bucket(objectType: ObjectType): HubSpotRecord[] {
    return objectType === "company" ? this.companies : this.contacts;
  }

  async search(input: SearchInput) {
    this.maybeRateLimit();
    const limit = Math.min(input.limit ?? 100, 100);
    const offset = input.after ? Number(input.after) : 0;
    const filtered = this.bucket(input.objectType).filter((record) => matches(record, input));
    const page = filtered.slice(offset, offset + limit);
    const next = offset + limit < filtered.length ? String(offset + limit) : null;
    return { results: structuredClone(page), nextAfter: next };
  }

  async getRecord(objectType: ObjectType, id: string): Promise<HubSpotRecord | null> {
    this.maybeRateLimit();
    const record = this.bucket(objectType).find((item) => item.id === id);
    return record ? structuredClone(record) : null;
  }

  async getAssociations(objectType: ObjectType, id: string) {
    const record = await this.getRecord(objectType, id);
    return record?.associations ?? { companies: [], contacts: [] };
  }

  async getPropertySchema(objectType: ObjectType) {
    const names =
      objectType === "contact"
        ? ["email", "firstname", "lastname", "phone", "company", "lifecyclestage", "hubspot_owner_id", "country", "state"]
        : ["name", "domain", "website", "phone", "lifecyclestage", "hubspot_owner_id", "country", "state"];
    return names.map((name) => ({ name, label: name, type: "string", objectType }));
  }

  async getPropertyHistory(objectType: ObjectType, id: string, properties: string[]) {
    const record = await this.getRecord(objectType, id);
    if (!record) return { available: false, history: {}, note: "Record not found." };
    const history: Record<string, { value: string | null; timestamp: string; source: string }[]> = {};
    for (const property of properties) {
      history[property] = [
        {
          value: record.properties[property] ?? null,
          timestamp: record.updatedAt ?? new Date().toISOString(),
          source: "fixture",
        },
      ];
    }
    return { available: true, history };
  }

  async findDuplicates(objectType: ObjectType, id: string) {
    const record = await this.getRecord(objectType, id);
    if (!record) return [];
    if (objectType === "contact") {
      const email = prop(record, "email").toLowerCase();
      return this.contacts.filter((item) => item.id !== id && email && prop(item, "email").toLowerCase() === email);
    }
    const domain = normalizeDomain(prop(record, "domain"));
    return this.companies.filter((item) => item.id !== id && domain && normalizeDomain(prop(item, "domain")) === domain);
  }

  async updateProperties(objectType: ObjectType, id: string, properties: Record<string, string | null>): Promise<WriteResult> {
    this.writes.push({ op: "updateProperties", input: { objectType, id, properties } });
    if (this.failWrites) {
      return { status: "failed", before: {}, after: properties, hubspotRequestId: null, error: "mock write failure" };
    }
    const record = this.bucket(objectType).find((item) => item.id === id);
    if (!record) {
      return { status: "failed", before: {}, after: properties, hubspotRequestId: null, error: "not found" };
    }
    const before: Record<string, string | null> = {};
    for (const [key, value] of Object.entries(properties)) {
      before[key] = record.properties[key] ?? null;
      record.properties[key] = value;
    }
    record.updatedAt = new Date().toISOString();
    record.properties.hs_lastmodifieddate = record.updatedAt;
    return { status: "executed", before, after: properties, hubspotRequestId: `mock_${this.writes.length}` };
  }

  async associate(contactId: string, companyId: string): Promise<WriteResult> {
    this.writes.push({ op: "associate", input: { contactId, companyId } });
    const contact = this.contacts.find((item) => item.id === contactId);
    const company = this.companies.find((item) => item.id === companyId);
    if (!contact || !company) {
      return { status: "failed", before: {}, after: {}, hubspotRequestId: null, error: "not found" };
    }
    if (!contact.associations.companies.includes(companyId)) contact.associations.companies.push(companyId);
    if (!company.associations.contacts.includes(contactId)) company.associations.contacts.push(contactId);
    contact.updatedAt = new Date().toISOString();
    return {
      status: "executed",
      before: { associatedcompanyid: null },
      after: { associatedcompanyid: companyId },
      hubspotRequestId: `mock_${this.writes.length}`,
    };
  }

  async createTask(input: { subject: string; body: string; objectType: ObjectType; objectId: string }): Promise<WriteResult> {
    this.writes.push({ op: "createTask", input });
    return {
      status: "executed",
      before: {},
      after: { subject: input.subject },
      hubspotRequestId: `mock_task_${this.writes.length}`,
    };
  }

  async merge(objectType: ObjectType, primaryId: string, mergeId: string): Promise<WriteResult> {
    this.writes.push({ op: "merge", input: { objectType, primaryId, mergeId } });
    return {
      status: "executed",
      before: { mergeId },
      after: { primaryId },
      hubspotRequestId: `mock_merge_${this.writes.length}`,
    };
  }

  touch(objectType: ObjectType, id: string, properties: Record<string, string | null>): void {
    const record = this.bucket(objectType).find((item) => item.id === id);
    if (!record) return;
    Object.assign(record.properties, properties);
    record.updatedAt = new Date().toISOString();
    record.properties.hs_lastmodifieddate = record.updatedAt;
  }

  private maybeRateLimit(): void {
    if (this.rateLimitRemaining <= 0) return;
    this.rateLimitRemaining -= 1;
    throw new HubSpotHttpError("rate limit", 429, 20, "mock-rate");
  }
}
