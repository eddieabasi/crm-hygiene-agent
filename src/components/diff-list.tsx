import type { PropertyChange } from "@/types/domain";

export function DiffList({ changes }: { changes: PropertyChange[] }) {
  if (changes.length === 0) return <p className="empty">No property changes.</p>;
  return (
    <div className="diff">
      {changes.map((change) => (
        <div className="diff-row" key={`${change.objectId}-${change.property}`}>
          <b>{change.property}</b>
          <div className="before"><span className="diff-label">Before</span>{change.before || "empty"}</div>
          <div className="after"><span className="diff-label">After</span>{change.after || "empty"}</div>
        </div>
      ))}
    </div>
  );
}
