"use client";

import { useState } from "react";
import type { PropertyChange } from "@/types/domain";

export function DecisionControls(props: { proposalId: string; changes: PropertyChange[]; disabled: boolean }) {
  const [comment, setComment] = useState("");
  const [changes, setChanges] = useState(props.changes);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(decision: "approve" | "reject", edited: boolean) {
    setPending(true);
    setMessage(null);
    const response = await fetch(`/api/approvals/${props.proposalId}/decision`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        decision,
        comment,
        editedChanges: edited ? changes : undefined,
      }),
    });
    const body = await response.json();
    setPending(false);
    if (!response.ok) {
      setMessage(body.error?.message ?? "Decision failed");
      return;
    }
    window.location.reload();
  }

  return (
    <form
      className="card"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <label htmlFor="comment">Comment</label>
      <textarea id="comment" value={comment} onChange={(event) => setComment(event.target.value)} rows={3} />
      <div className="diff" style={{ margin: "12px 0" }}>
        {changes.map((change, index) => (
          <label key={`${change.property}-${index}`}>
            New value for {change.property}
            <input
              aria-label={`New value for ${change.property}`}
              value={change.after ?? ""}
              onChange={(event) => {
                const next = changes.slice();
                const current = next[index];
                if (!current) return;
                next[index] = { ...current, after: event.target.value };
                setChanges(next);
              }}
            />
          </label>
        ))}
      </div>
      <div className="row-actions">
        <button className="btn" type="button" disabled={props.disabled || pending} onClick={() => submit("approve", false)}>
          Approve
        </button>
        <button className="btn secondary" type="button" disabled={props.disabled || pending} onClick={() => submit("approve", true)}>
          Edit and approve
        </button>
        <button className="btn danger" type="button" disabled={props.disabled || pending} onClick={() => submit("reject", false)}>
          Reject
        </button>
      </div>
      {props.disabled ? <p className="help">This proposal already has a decision.</p> : null}
      {message ? <p className="alert" role="alert">{message}</p> : null}
    </form>
  );
}
