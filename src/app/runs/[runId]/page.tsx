import Link from "next/link";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { Badge } from "@/components/ui";
import { getStore } from "@/db";

export default async function RunDetailPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const store = await getStore();
  const run = await store.getRun(runId);
  if (!run) notFound();
  const findings = await store.listFindings(runId);
  const proposals = await store.listProposals({ runId });
  return (
    <Shell pathname="/runs">
      <div className="topbar">
        <div>
          <h1>Run {run.id.slice(0, 8)}</h1>
          <p className="lede">{run.workspace.scanSummary ?? "Scan summary will appear when the scan agent finishes."}</p>
        </div>
        <Link className="btn" href={`/runs/${run.id}/trace`}>Open trace</Link>
      </div>
      <div className="row-actions" style={{ marginBottom: 16 }}>
        <Badge value={run.status} />
        <Badge value={run.trigger} />
        <Badge value={run.dryRun ? "dry_run" : "live"} />
      </div>
      {run.summary ? (
        <div className="grid stats">
          <div className="card stat"><strong>{run.summary.findings}</strong><span>Findings</span></div>
          <div className="card stat"><strong>{run.summary.dryRun}</strong><span>Dry-run</span></div>
          <div className="card stat"><strong>{run.summary.awaitingApproval}</strong><span>Awaiting</span></div>
          <div className="card stat"><strong>{run.summary.failed}</strong><span>Failed</span></div>
        </div>
      ) : null}
      {run.error ? <p role="alert">{run.error}</p> : null}
      <div className="card table-wrap" style={{ marginTop: 16 }}>
        <h2>Findings</h2>
        <table>
          <thead><tr><th>Issue</th><th>Object</th><th>Severity</th><th>Detector</th></tr></thead>
          <tbody>
            {findings.map((finding) => (
              <tr key={finding.id}>
                <td>{finding.issueType}</td>
                <td>{finding.objectIds.join(", ")}</td>
                <td><Badge value={finding.severity} /></td>
                <td>{finding.detector}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {findings.length === 0 ? <p className="empty">No findings recorded for this run.</p> : null}
      </div>
      <div className="card table-wrap" style={{ marginTop: 16 }}>
        <h2>Proposals</h2>
        <table>
          <thead><tr><th>Issue</th><th>Action</th><th>Policy</th><th>Status</th><th>Confidence</th></tr></thead>
          <tbody>
            {proposals.map((proposal) => (
              <tr key={proposal.id}>
                <td><Link href={`/approvals/${proposal.id}`}>{proposal.issueType}</Link></td>
                <td>{proposal.actionType}</td>
                <td>{proposal.policyOutcome ? <Badge value={proposal.policyOutcome} /> : "—"}</td>
                <td><Badge value={proposal.status} /></td>
                <td>{proposal.confidence.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {proposals.length === 0 ? <p className="empty">No proposals recorded for this run.</p> : null}
      </div>
    </Shell>
  );
}
