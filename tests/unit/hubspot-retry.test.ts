import { describe, expect, it } from "vitest";
import { HubSpotHttpError } from "@/integrations/hubspot/types";
import { withRetry } from "@/integrations/hubspot/retry";
import { invokeTool } from "@/tools/invoke";
import { runGraph } from "../helpers";

describe("hubspot retries", () => {
  it("honors retry-after and eventually succeeds", async () => {
    let calls = 0;
    const result = await withRetry(async () => {
      calls += 1;
      if (calls < 3) throw new HubSpotHttpError("slow down", 429, 5, "req");
      return "ok";
    });
    expect(result).toEqual({ value: "ok", retries: 2 });
  });

  it("retries a mock 429 inside the tool wrapper without writing", async () => {
    const harness = await runGraph({ dryRun: true });
    harness.hubspot.rateLimitRemaining = 2;
    const page = await invokeTool<{ results: unknown[] }>(harness.deps, "hubspot_search_contacts", { limit: 10 }, { agent: "scan" });
    expect(page.results.length).toBeGreaterThan(0);
    expect(harness.hubspot.writes).toEqual([]);
  });
});
