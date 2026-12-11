import { Shell } from "@/components/shell";
import { Badge, Card, Empty } from "@/components/ui";
import { RunScanButton } from "@/components/run-scan-button";
import { getStore } from "@/db";
import { loadSettings } from "@/settings/load";
import Link from "next/link";

export default async function OverviewPage() {
  const store = await getStore();
  const settings = await loadSettings(store);
  const runs = await store.listRuns(8);
  const pending = await store.listProposals({ status: "pending_approval" });
  const proposals = (await Promise.all(runs.map((run) => store.listProposals({ runId: run.id })))).flat();
  const findings = (await Promise.all(runs.map((run) => store.listFindings(run.id)))).flat();
  const byType: Record<string, number> = {};
  for (const finding of findings) byType[finding.issueType] = (byType[finding.issueType] ?? 0) + 1;
  const max = Math.max(1, ...Object.values(byType));
  const auto = proposals.filter((proposal) => proposal.status === "executed" || proposal.status === "dry_run").length;
  const approved = proposals.filter((proposal) => proposal.status === "approved" || proposal.status === "executed").length;

  return (
    <Shell pathname="/">
      <div className="topbar">
        <div>
          <h1>Overview</h1>
          <p className="lede">Recent hygiene runs, open approvals, and how the agent routed its decisions.</p>
        </div>
        <RunScanButton dryRunDefault={settings.dryRun} />
      </div>
      <section className="grid stats">
        <Card className="stat"><Link href="/runs"><strong>{runs.length}</strong><span>Recent runs</span></Link></Card>
        <Card className="stat"><Link href="/approvals"><strong>{pending.length}</strong><span>Open approvals</span></Link></Card>
        <Card className="stat"><strong>{auto}</strong><span>Auto or dry-run</span></Card>
        <Card className="stat"><strong>{approved}</strong><span>Approved path</span></Card>
      </section>
      <div className="grid split" style={{ marginTop: 16 }}>
        <Card>
          <h2>Issues by type</h2>
          {Object.keys(byType).length === 0 ? <p className="empty">Run a scan to see the catalog.</p> : null}
          {Object.entries(byType).map(([type, count]) => (
            <div key={type} className="issue-row">
              <span>{type.replaceAll("_", " ")}</span>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${(count / max) * 100}%` }} />
              </div>
              <span>{count}</span>
            </div>
          ))}
        </Card>
        <Card>
          <div className="section-head">
            <h2>Open approvals</h2>
            <Link href="/approvals">View all</Link>
          </div>
          {pending.length === 0 ? <p className="empty">None waiting.</p> : null}
          {pending.slice(0, 6).map((proposal) => (
            <p key={proposal.id}>
              <Link href={`/approvals/${proposal.id}`}>{proposal.issueType.replaceAll("_", " ")}</Link> <Badge value={proposal.severity} />
            </p>
          ))}
        </Card>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="section-head">
          <h2>Recent runs</h2>
          <Link href="/runs">View all</Link>
        </div>
        {runs.length === 0 ? (
          <Empty title="No runs yet" body="Start a scan to review findings, proposals, and traces." action={<RunScanButton dryRunDefault={settings.dryRun} />} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Run</th><th>Status</th><th>Trigger</th><th>When</th></tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td><Link href={`/runs/${run.id}`}>{run.id.slice(0, 8)}</Link></td>
                    <td><Badge value={run.status} /></td>
                    <td>{run.trigger}</td>
                    <td>{new Date(run.startedAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Shell>
  );
}
