import type { PropertyChange } from "@/types/domain";

export function DiffList({ changes }: { changes: PropertyChange[] }) {
  if (changes.length === 0) return <p className="empty">No property changes.</p>;
  return (
    <div className="diff">
      {changes.map((change) => (
        <div className="diff-row" key={`${change.objectId}-${change.property}`}>
          <b>{change.property}</b>
          <div className="before">{change.before || "empty"}</div>
          <div className="after">{change.after || "empty"}</div>
        </div>
      ))}
    </div>
  );
}
