"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function RunScanButton({ dryRunDefault = true }: { dryRunDefault?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dryRun: dryRunDefault }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error?.message ?? "Could not start the run");
        setPending(false);
        return;
      }
      router.push(`/runs/${body.run.id}`);
      router.refresh();
    } catch {
      setError("Could not start the run");
      setPending(false);
    }
  }

  return (
    <div>
      <button className="btn" type="button" onClick={start} disabled={pending}>
        {pending ? "Starting scan…" : "Run hygiene scan"}
      </button>
      {error ? <p className="alert" role="alert">{error}</p> : null}
    </div>
  );
}
