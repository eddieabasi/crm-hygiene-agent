import { z } from "zod";
import type { AgentDeps } from "@/agents/deps";
import { dataMessage, RESEARCH_PROMPT } from "@/agents/prompts";
import { stableId } from "@/lib/ids";
import { invokeTool } from "@/tools/invoke";
import type { Evidence, Finding } from "@/types/domain";

const researchSchema = z.object({
  summaries: z.array(
    z.object({
      findingId: z.string(),
      reasoningSummary: z.string(),
      evidenceIds: z.array(z.string()),
    }),
  ),
});

export async function researchNode(state: { runId: string }, deps: AgentDeps): Promise<Record<string, never>> {
  return deps.tracer.span({ name: "research", kind: "agent", agent: "research", input: { runId: state.runId } }, async () => {
    const run = await deps.store.getRun(state.runId);
    if (!run) throw new Error(`Run ${state.runId} not found`);
    const findings = await deps.store.listFindings(run.id);
    const added: Evidence[] = [];
    const observedAt = new Date().toISOString();

    for (const finding of findings) {
      try {
        for (const objectId of finding.objectIds) {
          const objectType = finding.objectType === "company" || objectId.startsWith("co_") ? guessType(finding, objectId) : finding.objectType;
          const loaded = await invokeTool<{ record: { id: string; updatedAt: string | null; properties: Record<string, string | null> } | null }>(
            deps,
            objectType === "company" ? "hubspot_get_company" : "hubspot_get_contact",
            objectType === "company" ? { companyId: objectId } : { contactId: objectId },
            { agent: "research" },
          );
          if (loaded.record) {
            added.push({
              id: stableId("ev", finding.id, "hubspot", "record", objectId),
              findingId: finding.id,
              runId: run.id,
              source: "hubspot",
              field: "record",
              value: { id: loaded.record.id, updatedAt: loaded.record.updatedAt },
              observedAt,
              note: `Re-read ${objectType} ${objectId} during research.`,
            });
          }
          const associations = await invokeTool<{ companies: string[]; contacts: string[] }>(
            deps,
            "hubspot_get_associations",
            { objectType, objectId },
            { agent: "research" },
          );
          added.push({
            id: stableId("ev", finding.id, "hubspot", "associations", objectId),
            findingId: finding.id,
            runId: run.id,
            source: "hubspot",
            field: "associations",
            value: associations,
            observedAt,
            note: `Associations for ${objectId}.`,
          });
          const history = await invokeTool<{ available: boolean; note?: string; history: Record<string, unknown> }>(
            deps,
            "hubspot_get_property_history",
            { objectType, objectId, properties: ["lifecyclestage", "email", "domain", "phone"] },
            { agent: "research" },
          );
          added.push({
            id: stableId("ev", finding.id, "hubspot", "property_history", objectId),
            findingId: finding.id,
            runId: run.id,
            source: history.available ? "hubspot" : "hubspot_unavailable",
            field: "property_history",
            value: history.available ? history.history : { unavailable: true, note: history.note ?? "unavailable" },
            observedAt,
            note: history.available ? "Property history snapshot." : history.note ?? "Property history is unavailable in this portal.",
          });
        }
        const duplicates = await invokeTool<{ results: Array<{ id: string }> }>(
          deps,
          "hubspot_find_duplicates",
          { objectType: finding.objectType, objectId: finding.objectIds[0] ?? "" },
          { agent: "research" },
        );
        if (duplicates.results.length > 0) {
          added.push({
            id: stableId("ev", finding.id, "hubspot", "duplicates", finding.objectIds[0] ?? finding.id),
            findingId: finding.id,
            runId: run.id,
            source: "hubspot",
            field: "duplicates",
            value: duplicates.results.map((item) => item.id),
            observedAt,
            note: "Duplicate lookup from the CRM.",
          });
        }
        finding.status = "researched";
      } catch (error) {
        finding.status = "error";
        finding.detected = {
          ...finding.detected,
          researchError: error instanceof Error ? error.message : "research failed",
        };
      }
    }

    await deps.store.upsertEvidence(added);
    await deps.store.upsertFindings(findings);
    const evidence = await deps.store.listEvidence(run.id);
    const payload = findings.map((finding) => ({
      findingId: finding.id,
      issueType: finding.issueType,
      evidenceIds: evidence.filter((item) => item.findingId === finding.id).map((item) => item.id),
    }));
    try {
      const completion = await deps.tracer.span(
        {
          name: "research.summarize",
          kind: "llm",
          agent: "research",
          metadata: { provider: deps.llm.id, model: deps.llm.model, promptVersion: RESEARCH_PROMPT.version },
        },
        () =>
          deps.llm.completeStructured({
            system: RESEARCH_PROMPT.system,
            promptVersion: RESEARCH_PROMPT.version,
            schema: researchSchema,
            schemaName: "ResearchSummaries",
            user: dataMessage("research", { findings: payload }),
          }),
      );
      const known = new Set(evidence.map((item) => item.id));
      for (const summary of completion.data.summaries) {
        const cited = summary.evidenceIds.filter((id) => known.has(id));
        const finding = findings.find((item) => item.id === summary.findingId);
        if (!finding || cited.length === 0) continue;
        finding.detected = { ...finding.detected, researchSummary: summary.reasoningSummary, citedEvidenceIds: cited };
      }
      await deps.store.upsertFindings(findings);
    } catch (error) {
      run.error = `Research summary failed: ${error instanceof Error ? error.message : "unknown"}`;
    }

    run.workspace.researchComplete = true;
    await deps.store.updateRun(run.id, { workspace: run.workspace, error: run.error });
    return {};
  });
}

function guessType(finding: Finding, objectId: string): "contact" | "company" {
  if (objectId.startsWith("co_")) return "company";
  if (objectId.startsWith("ct_")) return "contact";
  return finding.objectType;
}
