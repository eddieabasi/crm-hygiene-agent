import { describe, expect, it } from "vitest";
import { redact } from "@/tracing/redaction";

describe("redaction", () => {
  it("masks emails and phones and drops secrets", () => {
    const value = redact({
      email: "jane@acme.com",
      phone: "+1 (415) 555-2671",
      authorization: "Bearer secret-token",
      nested: { apiKey: "sk-live" },
    });
    const text = JSON.stringify(value);
    expect(text).not.toContain("jane@acme.com");
    expect(text).not.toContain("secret-token");
    expect(text).not.toContain("sk-live");
    expect(text).toContain("j***@acme.com");
    expect(text).toContain("[redacted]");
  });

  it("keeps contact details when TRACE_PII_MODE is full but still redacts secrets", () => {
    const value = redact({ email: "jane@acme.com", token: "abc" }, "full") as { email: string; token: string };
    expect(value.email).toBe("jane@acme.com");
    expect(value.token).toBe("[redacted]");
  });
});
