import { describe, expect, it } from "vitest";
import { executeProposals } from "@/agents/action";
import { runGraph } from "../helpers";

describe("idempotency", () => {
  it("does not apply the same proposal twice", async () => {
    const harness = await runGraph({ dryRun: false });
    const executed = (await harness.store.listProposals({ runId: harness.finished.id })).filter((proposal) => proposal.status === "executed" || proposal.status === "dry_run");
    expect(executed.length).toBeGreaterThan(0);
    const target = executed[0];
    if (!target) throw new Error("expected an executed proposal");
    const before = harness.hubspot.writes.length;
    await executeProposals(harness.deps, [target]);
    await executeProposals(harness.deps, [target]);
    expect(harness.hubspot.writes.length).toBe(before);
    expect(await harness.store.listActionResults(target.id)).toHaveLength(1);
  });
});
