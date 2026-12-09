export interface NotionPage {
  pageId: string;
  url: string;
}

export interface NotionAuditInput {
  title: string;
  runId: string;
  event: string;
  actor: string;
  objectLabel: string;
  action: string;
  result: string;
  timestamp: string;
  traceUrl: string;
}

export interface NotionProposalInput {
  proposalId: string;
  title: string;
  issueType: string;
  objectLabel: string;
  diff: string;
  confidence: number;
  severity: string;
  routing: string;
  status: string;
  approver: string;
  reasoning: string;
  traceUrl: string;
  existingPageId?: string | null;
}

export interface NotionEvidenceInput {
  evidenceId: string;
  findingId: string;
  source: string;
  field: string;
  value: string;
  observedAt: string;
  proposalId: string;
}

export interface NotionClient {
  readonly mode: "live" | "mock";
  createAuditEntry(input: NotionAuditInput): Promise<NotionPage>;
  upsertProposal(input: NotionProposalInput): Promise<NotionPage>;
  attachEvidence(input: NotionEvidenceInput): Promise<NotionPage>;
}

export class MockNotionClient implements NotionClient {
  readonly mode = "mock" as const;
  pages: Array<{ kind: string; input: unknown; pageId: string }> = [];
  failuresRemaining = 0;

  private next(kind: string, input: unknown): NotionPage {
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw new Error("Notion mock failure");
    }
    const pageId = `notion_${kind}_${this.pages.length + 1}`;
    this.pages.push({ kind, input, pageId });
    return { pageId, url: `https://www.notion.so/mock/${pageId}` };
  }

  async createAuditEntry(input: NotionAuditInput): Promise<NotionPage> {
    return this.next("audit", input);
  }

  async upsertProposal(input: NotionProposalInput): Promise<NotionPage> {
    if (input.existingPageId) {
      return { pageId: input.existingPageId, url: `https://www.notion.so/mock/${input.existingPageId}` };
    }
    return this.next("proposal", input);
  }

  async attachEvidence(input: NotionEvidenceInput): Promise<NotionPage> {
    return this.next("evidence", input);
  }
}

function richText(content: string) {
  return [{ type: "text" as const, text: { content: content.slice(0, 1900) } }];
}

function select(name: string) {
  return { select: { name: name.slice(0, 100) } };
}

export class LiveNotionClient implements NotionClient {
  readonly mode = "live" as const;

  constructor(
    private client: {
      pages: {
        create: (args: Record<string, unknown>) => Promise<{ id: string; url: string }>;
        update: (args: Record<string, unknown>) => Promise<{ id: string; url: string }>;
      };
    },
    private databases: { audit: string; proposals: string; evidence: string },
  ) {}

  async createAuditEntry(input: NotionAuditInput): Promise<NotionPage> {
    const page = await this.client.pages.create({
      parent: { database_id: this.databases.audit },
      properties: {
        Event: { title: richText(input.title) },
        "Run ID": { rich_text: richText(input.runId) },
        Actor: select(input.actor),
        Object: { rich_text: richText(input.objectLabel) },
        Action: { rich_text: richText(input.action) },
        Result: { rich_text: richText(input.result) },
        Timestamp: { date: { start: input.timestamp } },
        "Trace Link": { url: input.traceUrl },
      },
    });
    return { pageId: page.id, url: page.url };
  }

  async upsertProposal(input: NotionProposalInput): Promise<NotionPage> {
    const properties = {
      Proposal: { title: richText(input.title) },
      "Proposal ID": { rich_text: richText(input.proposalId) },
      "Issue Type": select(input.issueType),
      Object: { rich_text: richText(input.objectLabel) },
      Diff: { rich_text: richText(input.diff) },
      Confidence: { number: input.confidence },
      Severity: select(input.severity),
      Routing: select(input.routing),
      Status: select(input.status),
      Approver: { rich_text: richText(input.approver || "—") },
      Reasoning: { rich_text: richText(input.reasoning) },
      "Trace Link": { url: input.traceUrl },
    };
    if (input.existingPageId) {
      const page = await this.client.pages.update({ page_id: input.existingPageId, properties });
      return { pageId: page.id, url: page.url };
    }
    const page = await this.client.pages.create({
      parent: { database_id: this.databases.proposals },
      properties,
    });
    return { pageId: page.id, url: page.url };
  }

  async attachEvidence(input: NotionEvidenceInput): Promise<NotionPage> {
    const page = await this.client.pages.create({
      parent: { database_id: this.databases.evidence },
      properties: {
        Evidence: { title: richText(input.evidenceId) },
        Finding: { rich_text: richText(input.findingId) },
        Source: select(input.source),
        Field: { rich_text: richText(input.field) },
        Value: { rich_text: richText(input.value) },
        "Observed At": { date: { start: input.observedAt } },
        Proposal: { rich_text: richText(input.proposalId) },
      },
    });
    return { pageId: page.id, url: page.url };
  }
}
