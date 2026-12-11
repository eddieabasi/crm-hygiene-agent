import Link from "next/link";
import type { ReactNode } from "react";

const TONE: Record<string, string> = {
  completed: "good",
  executed: "good",
  approved: "good",
  auto_approved: "good",
  auto_execute: "good",
  dry_run: "tone-blue",
  running: "tone-blue",
  queued: "tone-blue",
  waiting_approval: "warn",
  pending_approval: "warn",
  needs_approval: "warn",
  low: "good",
  medium: "warn",
  high: "bad",
  failed: "bad",
  rejected: "bad",
  blocked: "bad",
  expired: "bad",
  cancelled: "bad",
  skipped: "",
  no_action: "",
};

export function Badge({ value }: { value: string }) {
  return <span className={`badge ${TONE[value] ?? ""}`}>{value.replaceAll("_", " ")}</span>;
}

export function Card(props: { children: ReactNode; className?: string }) {
  return <div className={`card ${props.className ?? ""}`}>{props.children}</div>;
}

export function Empty(props: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="card empty">
      <h2>{props.title}</h2>
      <p>{props.body}</p>
      {props.action}
    </div>
  );
}

export function RecordLink(props: { portalId: string | null; objectType: string; id: string }) {
  if (!props.portalId) return <span>{props.id}</span>;
  const typeId = props.objectType === "company" ? "0-2" : "0-1";
  return (
    <Link href={`https://app.hubspot.com/contacts/${props.portalId}/record/${typeId}/${props.id}`} target="_blank">
      {props.id}
    </Link>
  );
}
