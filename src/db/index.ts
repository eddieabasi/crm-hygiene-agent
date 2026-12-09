import { getEnv } from "@/lib/env";
import { getDb } from "@/db/client";
import { createDrizzleStore } from "@/db/drizzle-store";
import { MemoryStore } from "@/db/memory-store";
import type { CrmStore } from "@/db/store";

const globalStore = globalThis as { __crmStore?: CrmStore };

export async function getStore(): Promise<CrmStore> {
  if (globalStore.__crmStore) return globalStore.__crmStore;
  const env = getEnv();
  if (env.DATABASE_URL) {
    globalStore.__crmStore = createDrizzleStore(getDb());
    return globalStore.__crmStore;
  }
  const file = env.NODE_ENV === "test" ? undefined : ".data/store.json";
  globalStore.__crmStore = file ? await MemoryStore.open(file) : new MemoryStore();
  return globalStore.__crmStore;
}

export function resetStoreForTests(): void {
  globalStore.__crmStore = undefined;
}
