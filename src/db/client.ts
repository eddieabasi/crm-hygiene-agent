import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/db/schema";
import { getEnv } from "@/lib/env";

type Database = PostgresJsDatabase<typeof schema>;

const globalDb = globalThis as { __crmDb?: Database; __crmSql?: ReturnType<typeof postgres> };

export function getDb(): Database {
  if (globalDb.__crmDb) return globalDb.__crmDb;
  const url = getEnv().DATABASE_URL;
  if (!url) throw new Error("Missing environment variables: DATABASE_URL");
  const sql = postgres(url, { prepare: false, max: 1 });
  globalDb.__crmSql = sql;
  globalDb.__crmDb = drizzle(sql, { schema });
  return globalDb.__crmDb;
}

export async function pingDb(): Promise<"ok" | "error" | "not_configured"> {
  if (!getEnv().DATABASE_URL) return "not_configured";
  try {
    const sql = globalDb.__crmSql ?? postgres(getEnv().DATABASE_URL!, { prepare: false, max: 1 });
    await sql`select 1`;
    return "ok";
  } catch {
    return "error";
  }
}
