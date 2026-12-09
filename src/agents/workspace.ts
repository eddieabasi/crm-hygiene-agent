import type { RunScope, RunWorkspace } from "@/types/domain";

export function emptyWorkspace(): RunWorkspace {
  return {
    companies: [],
    contacts: [],
    companyAfter: null,
    contactAfter: null,
    companiesDone: false,
    contactsDone: false,
    scanComplete: false,
    researchComplete: false,
    decisionComplete: false,
    notified: false,
    auditComplete: false,
    continuation: 0,
    scanSummary: null,
  };
}

export function defaultScope(partial?: Partial<RunScope>): RunScope {
  return {
    objectTypes: partial?.objectTypes ?? ["company", "contact"],
    since: partial?.since ?? null,
    maxRecords: partial?.maxRecords ?? 200,
  };
}
