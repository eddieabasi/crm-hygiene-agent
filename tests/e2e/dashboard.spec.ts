import { expect, test } from "@playwright/test";

test("signs in, starts a scan, opens the trace, and approves a proposal", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@localhost");
  await page.getByLabel("Password").fill("dev-admin-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();

  await page.getByRole("button", { name: "Run hygiene scan" }).first().click();
  await expect(page.getByRole("heading", { name: /Run / })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Open trace" })).toBeVisible();
  await page.getByRole("link", { name: "Open trace" }).click();
  await expect(page.getByRole("heading", { name: "Trace" })).toBeVisible();
  await expect(page.getByText("hubspot_search_companies").first()).toBeVisible();

  await page.goto("/approvals");
  const proposal = page.getByRole("link").filter({ hasText: /orphaned|stale|conflicting|lifecycle|owner|missing/ }).first();
  await proposal.click();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText(/approve by admin@localhost via dashboard/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
});
