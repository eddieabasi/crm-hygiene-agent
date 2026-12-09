import { describe, expect, it } from "vitest";
import { calibrateConfidence, evaluatePolicy } from "@/policy/engine";
import { DEFAULT_SETTINGS } from "@/settings/defaults";
import type { PolicyInput } from "@/policy/engine";

function input(patch: Partial<PolicyInput>): PolicyInput {
  return {
    actionType: "update_properties",
    issueType: "formatting_inconsistency",
    severity: "low",
    risk: "low",
    confidence: 0.95,
    matchType: null,
    changes: [{ objectType: "company", objectId: "co", property: "name", before: "acme", after: "Acme" }],
    recordChanged: false,
    settings: { ...DEFAULT_SETTINGS, dryRun: false, allowMerge: false },
    dryRun: false,
    ...patch,
  };
}

describe("policy", () => {
  it("auto-executes a low formatting update above the threshold", () => {
    expect(evaluatePolicy(input({})).outcome).toBe("auto_execute");
  });

  it.each([
    [{ confidence: 0.89 }, "needs_approval"],
    [{ severity: "medium" as const }, "needs_approval"],
    [{ risk: "high" as const }, "needs_approval"],
    [{ recordChanged: true }, "needs_approval"],
    [{ issueType: "conflicting_values" as const }, "needs_approval"],
    [{ actionType: "merge" as const, settings: { ...DEFAULT_SETTINGS, allowMerge: true, dryRun: false } }, "needs_approval"],
    [{ actionType: "merge" as const }, "blocked"],
    [{ actionType: "delete" as const }, "blocked"],
    [{ actionType: "reassign_owner" as const }, "needs_approval"],
    [{ changes: [{ objectType: "contact" as const, objectId: "ct", property: "lifecyclestage", before: "lead", after: "customer" }] }, "needs_approval"],
    [{ settings: { ...DEFAULT_SETTINGS, killSwitch: true, dryRun: false } }, "blocked"],
    [{ actionType: "none" as const }, "no_action"],
    [{ actionType: "associate" as const, matchType: "exact_domain" as const, issueType: "orphaned_contact" as const }, "auto_execute"],
    [{ actionType: "associate" as const, matchType: "fuzzy_name" as const, issueType: "orphaned_contact" as const }, "needs_approval"],
  ])("routes %j to %s", (patch, outcome) => {
    expect(evaluatePolicy(input(patch)).outcome).toBe(outcome);
  });

  it("records every rule and the policy version", () => {
    const decision = evaluatePolicy(input({}));
    expect(decision.version).toBe("2026.1");
    expect(decision.reasons.map((reason) => reason.rule)).toEqual(
      expect.arrayContaining(["confidence_threshold", "dry_run", "kill_switch", "auto_allowlist"]),
    );
  });

  it("caps confidence when evidence is weak or the record changed", () => {
    expect(calibrateConfidence({ confidence: 0.99, evidenceCount: 0, recordChanged: false, touchesProtected: false }).confidence).toBe(0.5);
    expect(calibrateConfidence({ confidence: 0.99, evidenceCount: 2, recordChanged: true, touchesProtected: true }).confidence).toBe(0.4);
  });
});
