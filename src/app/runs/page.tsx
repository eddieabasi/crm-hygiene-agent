import Link from "next/link";
import { Shell } from "@/components/shell";
import { Badge } from "@/components/ui";
import { RunScanButton } from "@/components/run-scan-button";
import { getStore } from "@/db";
import { loadSettings } from "@/settings/load";

export default async function RunsPage() {
  const store = await getStore();
  const runs = await store.listRuns(100);
  const settings = await loadSettings(store);
  return (
    <Shell pathname="/runs">
      <div className="topbar">
        <div>
          <h1>Runs</h1>
          <p className="lede">Every scan, whether it came from the dashboard, cron, or the API.</p>
        </div>
        <RunScanButton dryRunDefault={settings.dryRun} />
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr><th>Run</th><th>Status</th><th>Trigger</th><th>Dry-run</th><th>Started</th><th>Duration</th></tr>
          </thead>
          <tbody>
            {runs.map((run) => {
              const seconds = run.finishedAt
                ? Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000))
                : null;
              return (
                <tr key={run.id}>
                  <td><Link href={`/runs/${run.id}`}>{run.id}</Link></td>
                  <td><Badge value={run.status} /></td>
                  <td>{run.trigger}</td>
                  <td>{run.dryRun ? "yes" : "no"}</td>
                  <td>{new Date(run.startedAt).toLocaleString()}</td>
                  <td>{seconds === null ? "In progress" : `${seconds}s`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {runs.length === 0 ? <p className="empty">No runs yet.</p> : null}
      </div>
    </Shell>
  );
}
