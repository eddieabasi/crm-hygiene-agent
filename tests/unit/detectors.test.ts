import { describe, expect, it } from "vitest";
import { detectIssues } from "@/detectors";
import { fixtureRecords } from "@/integrations/hubspot/fixtures";
import { DEFAULT_SETTINGS } from "@/settings/defaults";
import type { IssueType } from "@/types/domain";

const ALL: IssueType[] = [
  "missing_required_field",
  "invalid_email_format",
  "invalid_phone_format",
  "duplicate_contact",
  "duplicate_company",
  "orphaned_contact",
  "stale_record",
  "inconsistent_lifecycle",
  "missing_owner",
  "formatting_inconsistency",
  "domain_mismatch",
  "conflicting_values",
];

describe("detectors", () => {
  const { companies, contacts } = fixtureRecords(Date.parse("2026-06-01T00:00:00Z"));
  const hits = detectIssues({ companies, contacts, settings: DEFAULT_SETTINGS, now: new Date("2026-06-01T00:00:00Z") });

  it.each(ALL)("finds %s", (issueType) => {
    expect(hits.some((hit) => hit.issueType === issueType)).toBe(true);
  });

  it("respects a shorter staleness threshold", () => {
    const fresh = detectIssues({
      companies,
      contacts,
      settings: { ...DEFAULT_SETTINGS, staleAfterDays: 1 },
      now: new Date("2026-06-01T00:00:00Z"),
    });
    expect(fresh.filter((hit) => hit.issueType === "stale_record").length).toBeGreaterThan(
      hits.filter((hit) => hit.issueType === "stale_record").length,
    );
  });

  it("uses required field configuration", () => {
    const custom = detectIssues({
      companies,
      contacts,
      settings: { ...DEFAULT_SETTINGS, requiredFields: { contact: ["city"], company: ["city"] } },
      now: new Date("2026-06-01T00:00:00Z"),
    });
    const missing = custom.filter((hit) => hit.issueType === "missing_required_field");
    expect(missing.every((hit) => (hit.detected.missing as string[]).includes("city"))).toBe(true);
  });
});
