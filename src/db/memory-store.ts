import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CrmStore, ProposalFilter } from "@/db/store";
import type {
  ActionResult,
  Approval,
  AuditLogEntry,
  Evidence,
  Finding,
  NotificationRecord,
  Proposal,
  Run,
  TraceSpan,
  WebhookEvent,
} from "@/types/domain";

interface MemoryData {
  runs: Run[];
  findings: Finding[];
  evidence: Evidence[];
  proposals: Proposal[];
  approvals: Approval[];
  actionResults: ActionResult[];
  spans: TraceSpan[];
  audit: AuditLogEntry[];
  notifications: NotificationRecord[];
  settings: Record<string, unknown>;
  webhooks: WebhookEvent[];
}

function empty(): MemoryData {
  return {
    runs: [],
    findings: [],
    evidence: [],
    proposals: [],
    approvals: [],
    actionResults: [],
    spans: [],
    audit: [],
    notifications: [],
    settings: {},
    webhooks: [],
  };
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class MemoryStore implements CrmStore {
  private data: MemoryData = empty();
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(private file?: string) {}

  static async open(file?: string): Promise<MemoryStore> {
    const store = new MemoryStore(file);
    if (!file) return store;
    try {
      const raw = await readFile(file, "utf8");
      store.data = { ...empty(), ...JSON.parse(raw) };
    } catch {
      store.data = empty();
    }
    return store;
  }

  private persist(): void {
    if (!this.file) return;
    const file = this.file;
    const snapshot = JSON.stringify(this.data);
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(path.dirname(file), { recursive: true });
      const temp = `${file}.tmp`;
      await writeFile(temp, snapshot);
      await rename(temp, file);
    });
  }

  async flush(): Promise<void> {
    this.persist();
    await this.writeQueue;
  }

  async createRun(run: Run): Promise<void> {
    this.data.runs.push(clone(run));
    this.persist();
  }

  async updateRun(id: string, patch: Partial<Run>): Promise<void> {
    const run = this.data.runs.find((item) => item.id === id);
    if (!run) return;
    Object.assign(run, clone(patch));
    this.persist();
  }

  async getRun(id: string): Promise<Run | null> {
    const run = this.data.runs.find((item) => item.id === id);
    return run ? clone(run) : null;
  }

  async listRuns(limit = 50): Promise<Run[]> {
    return clone([...this.data.runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, limit));
  }

  async upsertFindings(rows: Finding[]): Promise<void> {
    for (const row of rows) {
      const index = this.data.findings.findIndex((item) => item.id === row.id);
      if (index >= 0) this.data.findings[index] = clone(row);
      else this.data.findings.push(clone(row));
    }
    this.persist();
  }

  async listFindings(runId: string): Promise<Finding[]> {
    return clone(this.data.findings.filter((item) => item.runId === runId));
  }

  async upsertEvidence(rows: Evidence[]): Promise<void> {
    for (const row of rows) {
      const index = this.data.evidence.findIndex((item) => item.id === row.id);
      if (index >= 0) this.data.evidence[index] = clone(row);
      else this.data.evidence.push(clone(row));
    }
    this.persist();
  }

  async listEvidence(runId: string): Promise<Evidence[]> {
    return clone(this.data.evidence.filter((item) => item.runId === runId));
  }

  async listEvidenceForFinding(findingId: string): Promise<Evidence[]> {
    return clone(this.data.evidence.filter((item) => item.findingId === findingId));
  }

  async upsertProposals(rows: Proposal[]): Promise<void> {
    for (const row of rows) {
      const index = this.data.proposals.findIndex((item) => item.id === row.id);
      if (index >= 0) this.data.proposals[index] = clone(row);
      else this.data.proposals.push(clone(row));
    }
    this.persist();
  }

  async updateProposal(id: string, patch: Partial<Proposal>): Promise<void> {
    const row = this.data.proposals.find((item) => item.id === id);
    if (!row) return;
    Object.assign(row, clone(patch), { updatedAt: new Date().toISOString() });
    this.persist();
  }

  async getProposal(id: string): Promise<Proposal | null> {
    const row = this.data.proposals.find((item) => item.id === id);
    return row ? clone(row) : null;
  }

  async listProposals(filter: ProposalFilter = {}): Promise<Proposal[]> {
    const statuses = filter.status
      ? Array.isArray(filter.status)
        ? filter.status
        : [filter.status]
      : null;
    return clone(
      this.data.proposals.filter((item) => {
        if (filter.runId && item.runId !== filter.runId) return false;
        if (statuses && !statuses.includes(item.status)) return false;
        return true;
      }),
    );
  }

  async insertApproval(row: Approval): Promise<void> {
    this.data.approvals.push(clone(row));
    this.persist();
  }

  async listApprovals(proposalId: string): Promise<Approval[]> {
    return clone(this.data.approvals.filter((item) => item.proposalId === proposalId));
  }

  async insertActionResult(row: ActionResult): Promise<void> {
    const existing = this.data.actionResults.find((item) => item.idempotencyKey === row.idempotencyKey);
    if (existing) return;
    this.data.actionResults.push(clone(row));
    this.persist();
  }

  async listActionResults(proposalId?: string): Promise<ActionResult[]> {
    return clone(
      this.data.actionResults.filter((item) => (proposalId ? item.proposalId === proposalId : true)),
    );
  }

  async getActionResultByKey(idempotencyKey: string): Promise<ActionResult | null> {
    const row = this.data.actionResults.find((item) => item.idempotencyKey === idempotencyKey);
    return row ? clone(row) : null;
  }

  async insertSpan(span: TraceSpan): Promise<void> {
    this.data.spans.push(clone(span));
    this.persist();
  }

  async updateSpan(id: string, patch: Partial<TraceSpan>): Promise<void> {
    const span = this.data.spans.find((item) => item.id === id);
    if (!span) return;
    Object.assign(span, clone(patch));
    this.persist();
  }

  async listSpans(traceId: string): Promise<TraceSpan[]> {
    return clone(
      this.data.spans
        .filter((item) => item.traceId === traceId)
        .sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
    );
  }

  async insertAudit(row: AuditLogEntry): Promise<void> {
    this.data.audit.push(clone(row));
    this.persist();
  }

  async updateAudit(id: string, patch: Partial<AuditLogEntry>): Promise<void> {
    const row = this.data.audit.find((item) => item.id === id);
    if (!row) return;
    Object.assign(row, clone(patch));
    this.persist();
  }

  async listAudit(filter: { runId?: string; notionSyncStatus?: AuditLogEntry["notionSyncStatus"] } = {}): Promise<AuditLogEntry[]> {
    return clone(
      this.data.audit.filter((item) => {
        if (filter.runId && item.runId !== filter.runId) return false;
        if (filter.notionSyncStatus && item.notionSyncStatus !== filter.notionSyncStatus) return false;
        return true;
      }),
    );
  }

  async insertNotification(row: NotificationRecord): Promise<void> {
    this.data.notifications.push(clone(row));
    this.persist();
  }

  async listNotifications(filter: { runId?: string; proposalId?: string } = {}): Promise<NotificationRecord[]> {
    return clone(
      this.data.notifications.filter((item) => {
        if (filter.runId && item.runId !== filter.runId) return false;
        if (filter.proposalId && item.proposalId !== filter.proposalId) return false;
        return true;
      }),
    );
  }

  async getSetting(key: string): Promise<unknown | null> {
    return key in this.data.settings ? clone(this.data.settings[key]) : null;
  }

  async setSetting(key: string, value: unknown): Promise<void> {
    this.data.settings[key] = clone(value);
    this.persist();
  }

  async listSettings(): Promise<Record<string, unknown>> {
    return clone(this.data.settings);
  }

  async insertWebhookEvent(row: WebhookEvent): Promise<boolean> {
    if (this.data.webhooks.some((item) => item.source === row.source && item.externalId === row.externalId)) {
      return false;
    }
    this.data.webhooks.push(clone(row));
    this.persist();
    return true;
  }

  async hasWebhookEvent(source: string, externalId: string): Promise<boolean> {
    return this.data.webhooks.some((item) => item.source === source && item.externalId === externalId);
  }
}

export function createMemoryStore(): MemoryStore {
  return new MemoryStore();
}
