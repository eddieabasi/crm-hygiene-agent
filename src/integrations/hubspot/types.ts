import type { HubSpotRecord, ObjectType } from "@/types/domain";

export interface SearchFilter {
  property: string;
  operator: "EQ" | "NEQ" | "LT" | "GT" | "HAS_PROPERTY" | "NOT_HAS_PROPERTY" | "CONTAINS_TOKEN";
  value?: string;
}

export interface SearchInput {
  objectType: ObjectType;
  filters?: SearchFilter[];
  properties?: string[];
  limit?: number;
  after?: string | null;
}

export interface SearchResult {
  results: HubSpotRecord[];
  nextAfter: string | null;
}

export interface PropertySchema {
  name: string;
  label: string;
  type: string;
  objectType: ObjectType;
}

export interface PropertyHistoryEntry {
  value: string | null;
  timestamp: string;
  source: string;
}

export interface WriteResult {
  status: "executed" | "dry_run" | "failed" | "conflict";
  before: Record<string, string | null>;
  after: Record<string, string | null>;
  hubspotRequestId: string | null;
  error?: string;
}

export interface HubSpotClient {
  readonly mode: "live" | "mock";
  search(input: SearchInput): Promise<SearchResult>;
  getRecord(objectType: ObjectType, id: string, properties?: string[]): Promise<HubSpotRecord | null>;
  getAssociations(objectType: ObjectType, id: string): Promise<{ companies: string[]; contacts: string[] }>;
  getPropertySchema(objectType: ObjectType): Promise<PropertySchema[]>;
  getPropertyHistory(objectType: ObjectType, id: string, properties: string[]): Promise<{
    available: boolean;
    history: Record<string, PropertyHistoryEntry[]>;
    note?: string;
  }>;
  findDuplicates(objectType: ObjectType, id: string): Promise<HubSpotRecord[]>;
  updateProperties(
    objectType: ObjectType,
    id: string,
    properties: Record<string, string | null>,
  ): Promise<WriteResult>;
  associate(contactId: string, companyId: string): Promise<WriteResult>;
  createTask(input: { subject: string; body: string; objectType: ObjectType; objectId: string }): Promise<WriteResult>;
  merge(objectType: ObjectType, primaryId: string, mergeId: string): Promise<WriteResult>;
}

export class HubSpotHttpError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfterMs: number | null = null,
    public requestId: string | null = null,
  ) {
    super(message);
    this.name = "HubSpotHttpError";
  }
}
