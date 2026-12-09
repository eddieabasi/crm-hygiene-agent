import Link from "next/link";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { TraceExplorer } from "@/components/trace-explorer";
import { getStore } from "@/db";

export default async function TracePage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const store = await getStore();
  const run = await store.getRun(runId);
  if (!run) notFound();
  const spans = await store.listSpans(run.traceId);
  return (
    <Shell pathname="/runs">
      <div className="topbar">
        <div>
          <h1>Trace</h1>
          <p className="lede">Agent steps, model summaries, tool calls, policy checks, and writes. Secrets are redacted and contact details are masked by default.</p>
        </div>
        <Link className="btn secondary" href={`/runs/${run.id}`}>Back to run</Link>
      </div>
      <TraceExplorer runId={run.id} initial={spans} live={run.status === "running" || run.status === "queued"} />
    </Shell>
  );
}
