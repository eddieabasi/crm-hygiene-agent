import Link from "next/link";
import { Shell } from "@/components/shell";
import { Badge } from "@/components/ui";
import { getStore } from "@/db";

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const params = await searchParams;
  const status = params.status || "pending_approval";
  const store = await getStore();
  const proposals = await store.listProposals(
    status === "all" || status === "blocked" ? {} : { status: status as "pending_approval" },
  );
  return (
    <Shell pathname="/approvals">
      <div className="topbar">
        <div>
          <h1>Approvals</h1>
          <p className="lede">Proposals that need a person, plus the ones already decided.</p>
        </div>
      </div>
      <div className="filters" aria-label="Approval filters">
        {["pending_approval", "approved", "rejected", "executed", "dry_run", "blocked", "all"].map((item) => (
          <Link
            key={item}
            className="badge"
            href={`/approvals?status=${item}`}
            aria-current={status === item ? "page" : undefined}
          >
            {item === "all" ? "all" : item.replaceAll("_", " ")}
          </Link>
        ))}
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr><th>Issue</th><th>Objects</th><th>Confidence</th><th>Severity</th><th>Status</th></tr>
          </thead>
          <tbody>
            {proposals
              .filter((proposal) => (status === "blocked" ? proposal.policyOutcome === "blocked" : true))
              .map((proposal) => (
                <tr key={proposal.id}>
                  <td><Link href={`/approvals/${proposal.id}`}>{proposal.issueType}</Link></td>
                  <td>{proposal.objectIds.join(", ")}</td>
                  <td>{proposal.confidence.toFixed(2)}</td>
                  <td><Badge value={proposal.severity} /></td>
                  <td><Badge value={proposal.status} /></td>
                </tr>
              ))}
          </tbody>
        </table>
        {proposals.length === 0 ? <p className="empty">Nothing in this queue.</p> : null}
      </div>
    </Shell>
  );
}
