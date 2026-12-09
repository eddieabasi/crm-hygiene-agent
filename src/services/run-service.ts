import { MemorySaver, Command, isGraphInterrupt } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { compileHygieneGraph } from "@/agents/state";
import type { AgentDeps } from "@/agents/deps";
import { emptyWorkspace, defaultScope } from "@/agents/workspace";
import { getEnv } from "@/lib/env";
import { newId } from "@/lib/ids";
import { logger } from "@/lib/logger";
import type { Run, RunScope, RunTrigger } from "@/types/domain";

const memorySavers = new Map<string, MemorySaver>();
let postgresSaver: PostgresSaver | null = null;

export function memorySaverFor(runId: string): MemorySaver {
  const existing = memorySavers.get(runId);
  if (existing) return existing;
  const created = new MemorySaver();
  memorySavers.set(runId, created);
  return created;
}

export function getCheckpointer(runId: string) {
  const env = getEnv();
  if (env.DATABASE_URL && env.INTEGRATION_MODE === "live") {
    postgresSaver ??= PostgresSaver.fromConnString(env.DATABASE_URL);
    return postgresSaver;
  }
  return memorySaverFor(runId);
}

export async function createRun(
  deps: AgentDeps,
  input: { trigger: RunTrigger; startedBy: string | null; dryRun?: boolean; scope?: Partial<RunScope> },
): Promise<Run> {
  const now = new Date().toISOString();
  const id = newId();
  const run: Run = {
    id,
    trigger: input.trigger,
    status: "queued",
    dryRun: input.dryRun ?? deps.settings.dryRun,
    startedBy: input.startedBy,
    startedAt: now,
    finishedAt: null,
    summary: null,
    error: null,
    traceId: newId(),
    scope: { ...defaultScope(input.scope), maxRecords: input.scope?.maxRecords ?? deps.settings.maxRecords },
    threadId: id,
    workspace: emptyWorkspace(),
  };
  await deps.store.createRun(run);
  return run;
}

function interruptValue(result: unknown): { type?: string } | null {
  if (!result || typeof result !== "object" || !("__interrupt__" in result)) return null;
  const interrupts = (result as { __interrupt__?: Array<{ value?: { type?: string } }> }).__interrupt__;
  return interrupts?.[0]?.value ?? null;
}

async function executeOnce(
  deps: AgentDeps,
  runId: string,
  options?: { checkpointer?: MemorySaver | PostgresSaver },
): Promise<Run> {
  const existing = await deps.store.getRun(runId);
  if (!existing) throw new Error(`Run ${runId} not found`);
  if (existing.status === "cancelled" || existing.status === "completed" || existing.status === "waiting_approval") {
    return existing;
  }
  const threadId = `${existing.id}:${existing.workspace.continuation}`;
  await deps.store.updateRun(runId, { status: "running", threadId });
  const checkpointer = options?.checkpointer ?? getCheckpointer(existing.id);
  const graph = compileHygieneGraph(deps, checkpointer);
  try {
    const result = await deps.tracer.span(
      { name: "run", kind: "run", agent: "supervisor", parentSpanId: null, input: { trigger: existing.trigger, dryRun: existing.dryRun } },
      () =>
        graph.invoke(
          { runId: existing.id, traceId: existing.traceId, paused: false, route: "supervisor" },
          { configurable: { thread_id: threadId } },
        ),
    );
    if (interruptValue(result)?.type === "approval") {
      await deps.store.updateRun(runId, { status: "waiting_approval" });
    }
  } catch (error) {
    if (isGraphInterrupt(error)) {
      await deps.store.updateRun(runId, { status: "waiting_approval" });
    } else {
      const message = error instanceof Error ? error.message : "Run failed";
      logger.error({ err: error, runId }, "hygiene run failed");
      await deps.store.updateRun(runId, { status: "failed", error: message, finishedAt: new Date().toISOString() });
    }
  }
  const after = await deps.store.getRun(runId);
  if (!after) throw new Error(`Run ${runId} disappeared`);
  return after;
}

export async function executeRun(
  deps: AgentDeps,
  runId: string,
  options?: { checkpointer?: MemorySaver | PostgresSaver },
): Promise<Run> {
  let latest = await deps.store.getRun(runId);
  if (!latest) throw new Error(`Run ${runId} not found`);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    latest = await executeOnce(deps, runId, options);
    if (latest.status !== "running" || latest.workspace.scanComplete) break;
  }
  return latest;
}

export async function resumeRun(
  deps: AgentDeps,
  runId: string,
  decisions: Array<{ proposalId: string; decision: "approve" | "reject"; approver: string; comment?: string }>,
  options?: { checkpointer?: MemorySaver | PostgresSaver },
): Promise<Run | null> {
  const run = await deps.store.getRun(runId);
  if (!run) return null;
  const checkpointer = options?.checkpointer ?? getCheckpointer(run.id);
  const graph = compileHygieneGraph(deps, checkpointer);
  try {
    await graph.invoke(new Command({ resume: { decisions } }), { configurable: { thread_id: run.threadId } });
  } catch (error) {
    if (!isGraphInterrupt(error)) throw error;
  }
  return deps.store.getRun(runId);
}

export async function cancelRun(deps: AgentDeps, runId: string): Promise<Run | null> {
  const run = await deps.store.getRun(runId);
  if (!run) return null;
  if (run.status === "completed" || run.status === "failed") return run;
  await deps.store.updateRun(runId, { status: "cancelled", finishedAt: new Date().toISOString() });
  return deps.store.getRun(runId);
}
