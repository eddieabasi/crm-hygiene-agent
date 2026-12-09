import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing environment variables: DATABASE_URL");
  const sql = postgres(url, { prepare: false, max: 1 });
  const db = drizzle(sql);
  await migrate(db, { migrationsFolder: "drizzle" });
  const checkpointer = PostgresSaver.fromConnString(url);
  await checkpointer.setup();
  await sql.end();
  console.log("Applied Drizzle migrations and LangGraph checkpoint tables.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
