import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { emptyWorkspace } from "@/agents/workspace";

describe("migrations", () => {
  it("applies the Postgres schema and can store a run", async () => {
    const client = new PGlite();
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: "drizzle" });
    await db.insert(schema.runs).values({
      id: "run_migration",
      trigger: "manual",
      status: "queued",
      dryRun: true,
      startedBy: "test",
      startedAt: "2026-06-01T00:00:00.000Z",
      finishedAt: null,
      summary: null,
      error: null,
      traceId: "trace_migration",
      scope: { objectTypes: ["contact", "company"], since: null, maxRecords: 50 },
      threadId: "run_migration:0",
      workspace: emptyWorkspace(),
    });
    const [row] = await db.select().from(schema.runs).where(eq(schema.runs.id, "run_migration"));
    expect(row?.status).toBe("queued");
    expect(row?.dryRun).toBe(true);
    await client.close();
  });
});
