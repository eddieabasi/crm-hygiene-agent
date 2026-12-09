import { z } from "zod";
import type { AgentDeps } from "@/agents/deps";
import { dataMessage, SCAN_PROMPT } from "@/agents/prompts";
import { detectIssues } from "@/detectors";
import { stableId } from "@/lib/ids";
import { invokeTool } from "@/tools/invoke";
import type { Evidence, Finding, HubSpotRecord, Run } from "@/types/domain";

const INVOCATION_BUDGET_MS = 20_000;

const summarySchema = z.object({ summary: z.string().min(1) });

async function loadRun(deps: AgentDeps, runId: string): Promise<Run> {
  const run = await deps.store.getRun(runId);
  if (!run) throw new Error(`Run ${runId} not found`);
  return run;
}

export async function scanNode(state: { runId: string }, deps: AgentDeps): Promise<{ paused: boolean }> {
  return deps.tracer.span({ name: "scan", kind: "agent", agent: "scan", input: { runId: state.runId } }, async () => {
    const run = await loadRun(deps, state.runId);
    if (run.status === "cancelled") return { paused: false };
    const started = Date.now();
    const workspace = run.workspace;
    const scope = run.scope;
    const filters = scope.since
      ? [{ property: "hs_lastmodifieddate", operator: "GT" as const, value: scope.since }]
      : [];
    let paused = false;

    const pull = async (objectType: "company" | "contact", after: string | null) => {
      const tool = objectType === "company" ? "hubspot_search_companies" : "hubspot_search_contacts";
      const page = await invokeTool<{ results: HubSpotRecord[]; nextAfter: string | null }>(
        deps,
        tool,
        { filters, limit: Math.min(deps.settings.pageSize, 100), after },
        { agent: "scan" },
      );
      return page;
    };

    if (scope.objectTypes.includes("company") && !workspace.companiesDone) {
      while (workspace.companies.length + workspace.contacts.length < scope.maxRecords) {
        if (Date.now() - started > INVOCATION_BUDGET_MS) {
          paused = true;
          break;
        }
        const page = await pull("company", workspace.companyAfter);
        workspace.companies.push(...page.results);
        workspace.companyAfter = page.nextAfter;
        if (!page.nextAfter) {
          workspace.companiesDone = true;
          break;
        }
      }
    } else {
      workspace.companiesDone = true;
    }

    if (!paused && scope.objectTypes.includes("contact") && !workspace.contactsDone) {
      while (workspace.companies.length + workspace.contacts.length < scope.maxRecords) {
        if (Date.now() - started > INVOCATION_BUDGET_MS) {
          paused = true;
          break;
        }
        const page = await pull("contact", workspace.contactAfter);
        workspace.contacts.push(...page.results);
        workspace.contactAfter = page.nextAfter;
        if (!page.nextAfter) {
          workspace.contactsDone = true;
          break;
        }
      }
    } else if (!scope.objectTypes.includes("contact")) {
      workspace.contactsDone = true;
    }

    if (workspace.companies.length + workspace.contacts.length >= scope.maxRecords) {
      workspace.companiesDone = true;
      workspace.contactsDone = true;
    }

    const scanComplete = workspace.companiesDone && workspace.contactsDone && !paused;
    if (scanComplete) {
      await invokeTool(deps, "hubspot_get_properties_schema", { objectType: "contact" }, { agent: "scan" });
      const hits = detectIssues({
        companies: workspace.companies,
        contacts: workspace.contacts,
        settings: deps.settings,
      });
      const now = new Date().toISOString();
      const findings: Finding[] = [];
      const evidenceRows: Evidence[] = [];
      for (const hit of hits) {
        const findingId = stableId("find", run.id, hit.issueType, [...hit.objectIds].sort().join(","), hit.detector);
        findings.push({
          id: findingId,
          runId: run.id,
          issueType: hit.issueType,
          objectType: hit.objectType,
          objectIds: hit.objectIds,
          detected: {
            ...hit.detected,
            suggestedChanges: hit.suggestedChanges,
            matchType: hit.matchType,
            expectedModifiedAt: hit.expectedModifiedAt,
          },
          detector: hit.detector,
          severity: hit.severity,
          status: "open",
          createdAt: now,
        });
        hit.evidence.forEach((item, index) => {
          evidenceRows.push({
            id: stableId("ev", findingId, item.source, item.field, String(index), JSON.stringify(item.value)),
            findingId,
            runId: run.id,
            ...item,
          });
        });
      }
      await deps.store.upsertFindings(findings);
      await deps.store.upsertEvidence(evidenceRows);
      let summary = `Detectors found ${findings.length} hygiene findings.`;
      try {
        const completion = await deps.tracer.span(
          {
            name: "scan.summarize",
            kind: "llm",
            agent: "scan",
            input: { promptVersion: SCAN_PROMPT.version },
            metadata: { provider: deps.llm.id, model: deps.llm.model, promptVersion: SCAN_PROMPT.version },
          },
          () =>
            deps.llm.completeStructured({
              system: SCAN_PROMPT.system,
              promptVersion: SCAN_PROMPT.version,
              schema: summarySchema,
              schemaName: "ScanSummary",
              user: dataMessage("scan", {
                count: findings.length,
                byType: findings.reduce<Record<string, number>>((acc, finding) => {
                  acc[finding.issueType] = (acc[finding.issueType] ?? 0) + 1;
                  return acc;
                }, {}),
              }),
            }),
        );
        summary = completion.data.summary;
      } catch (error) {
        summary = `${summary} Summary model failed: ${error instanceof Error ? error.message : "unknown"}.`;
      }
      workspace.scanSummary = summary;
    }

    workspace.scanComplete = scanComplete;
    workspace.continuation += paused ? 1 : 0;
    await deps.store.updateRun(run.id, { workspace, status: "running" });
    return { paused };
  });
}
