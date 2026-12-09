import { describe, expect, it } from "vitest";
import { renderEmail } from "@/emails/render-email";
import { DEFAULT_SETTINGS } from "@/settings/defaults";

describe("email branding", () => {
  it("renders the configured color and footer in html and text", async () => {
    const branding = { ...DEFAULT_SETTINGS.branding, brandColor: "#123456", footerText: "Custom footer line", senderName: "Northwind Hygiene" };
    const rendered = await renderEmail("failure", { branding, runId: "run_1", message: "boom" });
    expect(rendered.html).toContain("#123456");
    expect(rendered.html).toContain("Custom footer line");
    expect(rendered.text.toLowerCase()).toContain("custom footer");
    expect(rendered.subject).toContain("run_1");
  });
});
