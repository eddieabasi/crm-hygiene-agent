import { describe, expect, it } from "vitest";
import { syncNotionEntry } from "@/agents/audit";
import { newId } from "@/lib/ids";
import { runGraph } from "../helpers";

describe("notion sync", () => {
  it("keeps the audit row when Notion fails and retries it", async () => {
    const harness = await runGraph({ dryRun: true });
    harness.notion.failuresRemaining = 1;
    const entry = {
      id: newId(),
      runId: harness.finished.id,
      proposalId: null,
      eventType: "run_summary",
      actor: "agent" as const,
      payload: { objectLabel: "run", action: "summarize", result: "ok" },
      notionPageId: null,
      notionSyncStatus: "pending" as const,
      createdAt: new Date().toISOString(),
    };
    await harness.store.insertAudit(entry);
    await syncNotionEntry(harness.deps, entry, "http://localhost:3000/trace");
    const pending = await harness.store.listAudit({ notionSyncStatus: "pending" });
    expect(pending.some((row) => row.id === entry.id)).toBe(true);
    await syncNotionEntry(harness.deps, entry, "http://localhost:3000/trace");
    const synced = await harness.store.listAudit({ runId: harness.finished.id });
    expect(synced.find((row) => row.id === entry.id)?.notionSyncStatus).toBe("synced");
  });
});
