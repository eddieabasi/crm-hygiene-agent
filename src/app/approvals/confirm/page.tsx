import { readEmailActionToken } from "@/lib/security";
import { authSecret } from "@/lib/auth";
import { getStore } from "@/db";

export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token ?? "";
  const payload = token ? await readEmailActionToken(token, authSecret()) : null;
  const proposal = payload ? await (await getStore()).getProposal(payload.proposalId) : null;
  return (
    <main className="main auth-card" id="main" style={{ maxWidth: 640 }}>
      <h1>Confirm decision</h1>
      <p className="lede">This page does not change anything until you submit. The link is signed, expires, and works once.</p>
      {!payload || !proposal ? <p className="alert" role="alert">This link is invalid or expired.</p> : (
        <form className="card" action="/api/approvals/email-confirm" method="post">
          <input type="hidden" name="token" value={token} />
          <p>{proposal.issueType} on {proposal.objectIds.join(", ")}</p>
          <p>{proposal.reasoningSummary}</p>
          <div className="row-actions">
            <button className="btn" name="decision" value="approve" type="submit">Confirm approval</button>
            <button className="btn danger" name="decision" value="reject" type="submit">Confirm rejection</button>
          </div>
        </form>
      )}
    </main>
  );
}
