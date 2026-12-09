import { MemoryStore } from "../src/db/memory-store";
import { startAndExecute } from "../src/services/container";

async function main() {
  const store = await MemoryStore.open(".data/store.json");
  const dryRun = process.env.DRY_RUN !== "false";
  const run = await startAndExecute(store, {
    trigger: "manual",
    startedBy: "cli",
    dryRun,
  });
  await store.flush();
  console.log(JSON.stringify({ id: run.id, status: run.status, summary: run.summary, error: run.error }, null, 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
