import Link from "next/link";
import { notFound } from "next/navigation";
import { DecisionControls } from "@/components/decision-controls";
import { DiffList } from "@/components/diff-list";
import { Shell } from "@/components/shell";
import { Badge } from "@/components/ui";
import { getStore } from "@/db";
import { loadSettings } from "@/settings/load";

export default async function ProposalPage({ params }: { params: Promise<{ proposalId: string }> }) {
  const { proposalId } = await params;
  const store = await getStore();
  const proposal = await store.getProposal(proposalId);
  if (!proposal) notFound();
  const settings = await loadSettings(store);
  const evidence = await store.listEvidenceForFinding(proposal.findingId);
  const approvals = await store.listApprovals(proposal.id);
  const results = await store.listActionResults(proposal.id);
  const audit = (await store.listAudit({ runId: proposal.runId })).filter((entry) => entry.proposalId === proposal.id);
  const finding = (await store.listFindings(proposal.runId)).find((item) => item.id === proposal.findingId);
  return (
    <Shell pathname="/approvals">
      <div className="topbar">
        <div>
          <h1>{proposal.issueType.replaceAll("_", " ")}</h1>
          <p className="lede">{proposal.reasoningSummary}</p>
        </div>
        <Link className="btn secondary" href={`/runs/${proposal.runId}/trace`}>Trace</Link>
      </div>
      <div className="row-actions" style={{ marginBottom: 16 }}>
        <Badge value={proposal.status} />
        {proposal.policyOutcome ? <Badge value={proposal.policyOutcome} /> : null}
        <Badge value={proposal.severity} />
        <Badge value={proposal.risk} />
        <span>confidence {proposal.confidence.toFixed(2)}</span>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "1.2fr 0.8fr" }}>
        <div className="card">
          <h2>Diff</h2>
          <DiffList changes={proposal.changes} />
          <p>Objects: {proposal.objectIds.join(", ")} {settings.portalId ? `(portal ${settings.portalId})` : ""}</p>
        </div>
        <DecisionControls proposalId={proposal.id} changes={proposal.changes} disabled={proposal.status !== "pending_approval"} />
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Decision path</h2>
        <div className="steps">
          <div className="step"><strong>Finding</strong><p>{finding?.detector}: {finding?.issueType}</p></div>
          <div className="step">
            <strong>Evidence</strong>
            {evidence.map((item) => (
              <p key={item.id}><code>{item.id.slice(0, 12)}</code> {item.source}.{item.field} — {item.note}</p>
            ))}
          </div>
          <div className="step"><strong>Policy {proposal.policyVersion}</strong>
            {proposal.policyReasons.map((reason) => (
              <p key={reason.rule}>{reason.passed ? "pass" : "hold"} · {reason.rule}: {reason.detail}</p>
            ))}
          </div>
          <div className="step"><strong>Approval</strong>
            {approvals.length === 0 ? <p>No decision yet.</p> : approvals.map((approval) => (
              <p key={approval.id}>{approval.decision} by {approval.approver} via {approval.channel}. {approval.comment}</p>
            ))}
          </div>
          <div className="step"><strong>Action</strong>
            {results.length === 0 ? <p>Not executed.</p> : results.map((result) => (
              <p key={result.id}>{result.status} {result.error ?? ""} {result.hubspotRequestId ?? ""}</p>
            ))}
          </div>
          <div className="step"><strong>Audit</strong>
            {audit.map((entry) => (
              <p key={entry.id}>{entry.eventType} · Notion {entry.notionSyncStatus} {entry.notionPageId ? `· ${entry.notionPageId}` : ""}</p>
            ))}
          </div>
        </div>
      </div>
    </Shell>
  );
}
