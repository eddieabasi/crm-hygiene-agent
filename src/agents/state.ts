import { Annotation, END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { actionNode } from "@/agents/action";
import { auditNode, notifyNode } from "@/agents/audit";
import { decisionNode } from "@/agents/decision";
import type { AgentDeps } from "@/agents/deps";
import { researchNode } from "@/agents/research";
import { scanNode } from "@/agents/scan";

export const HygieneAnnotation = Annotation.Root({
  runId: Annotation<string>({ reducer: (_left, right) => right, default: () => "" }),
  traceId: Annotation<string>({ reducer: (_left, right) => right, default: () => "" }),
  paused: Annotation<boolean>({ reducer: (_left, right) => right, default: () => false }),
  route: Annotation<string>({ reducer: (_left, right) => right, default: () => "scan" }),
});

export type HygieneState = typeof HygieneAnnotation.State;

export function compileHygieneGraph(deps: AgentDeps, checkpointer: BaseCheckpointSaver) {
  const graph = new StateGraph(HygieneAnnotation)
    .addNode("supervisor", async (state) => {
      const update = await routeSupervisor(state, deps);
      return update;
    })
    .addNode("scan", async (state) => scanNode(state, deps))
    .addNode("research", async (state) => researchNode(state, deps))
    .addNode("decision", async (state) => decisionNode(state, deps))
    .addNode("action", async (state) => actionNode(state, deps))
    .addNode("notify", async (state) => notifyNode(state, deps))
    .addNode("approval", async (state) => approvalGate(state, deps))
    .addNode("audit", async (state) => auditNode(state, deps))
    .addEdge(START, "supervisor")
    .addConditionalEdges("supervisor", (state) => state.route, ["scan", "research", "decision", "action", "notify", "approval", "audit", END])
    .addEdge("scan", "supervisor")
    .addEdge("research", "supervisor")
    .addEdge("decision", "supervisor")
    .addEdge("action", "supervisor")
    .addEdge("notify", "supervisor")
    .addEdge("approval", "supervisor")
    .addEdge("audit", "supervisor");

  return graph.compile({ checkpointer });
}

async function routeSupervisor(state: HygieneState, deps: AgentDeps): Promise<Partial<HygieneState>> {
  if (state.paused) {
    await deps.tracer.span(
      {
        name: "supervisor",
        kind: "supervisor",
        agent: "supervisor",
        input: { paused: true },
        metadata: { next: END, reason: "Invocation budget exhausted. Continuation will resume the scan." },
      },
      async () => ({ next: END }),
    );
    return { route: END, paused: false };
  }
  const run = await deps.store.getRun(state.runId);
  if (!run || run.status === "cancelled") {
    return { route: END };
  }
  const proposals = await deps.store.listProposals({ runId: run.id });
  const workspace = run.workspace;
  let route: string = END;
  let reason = "All workers finished.";
  if (!workspace.scanComplete) {
    route = "scan";
    reason = "Scan is incomplete.";
  } else if (!workspace.researchComplete) {
    route = "research";
    reason = "Findings still need evidence.";
  } else if (!workspace.decisionComplete) {
    route = "decision";
    reason = "Findings still need a decision.";
  } else if (proposals.some((proposal) => proposal.status === "auto_approved")) {
    route = "action";
    reason = "Auto-approved proposals are ready. Routing is deterministic.";
  } else if (proposals.some((proposal) => proposal.status === "pending_approval") && !workspace.notified) {
    route = "notify";
    reason = "Approval requests have not been sent.";
  } else if (proposals.some((proposal) => proposal.status === "pending_approval")) {
    route = "approval";
    reason = "Human approval is required. The graph will interrupt.";
  } else if (proposals.some((proposal) => proposal.status === "approved")) {
    route = "action";
    reason = "Approved proposals are ready to execute.";
  } else if (!workspace.auditComplete) {
    route = "audit";
    reason = "The run still needs an audit record.";
  }
  await deps.tracer.span(
    {
      name: "supervisor",
      kind: "supervisor",
      agent: "supervisor",
      input: { scanComplete: workspace.scanComplete, decisionComplete: workspace.decisionComplete },
      metadata: { next: route, reason },
    },
    async () => ({ next: route, reason }),
  );
  return { route };
}

async function approvalGate(state: HygieneState, deps: AgentDeps): Promise<Partial<HygieneState>> {
  const { interrupt } = await import("@langchain/langgraph");
  const pending = (await deps.store.listProposals({ runId: state.runId })).filter((proposal) => proposal.status === "pending_approval");
  const decisions = interrupt({
    type: "approval",
    runId: state.runId,
    proposalIds: pending.map((proposal) => proposal.id),
  }) as { decisions?: Array<{ proposalId: string; decision: "approve" | "reject"; approver: string; comment?: string }> };
  const { applyGraphDecisions } = await import("@/services/approval-service");
  await applyGraphDecisions(deps, decisions?.decisions ?? []);
  return {};
}
