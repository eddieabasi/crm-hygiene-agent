import { describe, expect, it } from "vitest";
import { createEmailActionToken, readEmailActionToken } from "@/lib/security";

describe("email action tokens", () => {
  it("round-trips and rejects expired or tampered tokens", async () => {
    const issued = await createEmailActionToken("proposal_1", "secret", 1000);
    expect((await readEmailActionToken(issued.token, "secret", issued.exp - 10))?.proposalId).toBe("proposal_1");
    expect(await readEmailActionToken(issued.token, "secret", issued.exp + 10)).toBeNull();
    expect(await readEmailActionToken(`${issued.token}x`, "secret", issued.exp - 10)).toBeNull();
    expect(await readEmailActionToken(issued.token, "other-secret", issued.exp - 10)).toBeNull();
  });
});
