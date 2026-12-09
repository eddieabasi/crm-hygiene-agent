import { pingDb } from "@/db/client";
import { getEnv, integrationFlags, missingLiveSecrets } from "@/lib/env";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = getEnv();
  const flags = integrationFlags(env);
  const database = flags.database === "memory" ? "memory" : await pingDb();
  return json({
    ok: database !== "error",
    mode: flags.mode,
    checks: {
      database,
      hubspot: flags.hubspot,
      notion: flags.notion,
      slack: flags.slack,
      email: flags.email,
      llm: flags.llm,
      dryRun: env.DRY_RUN === "true",
      killSwitch: env.AUTOMATION_KILL_SWITCH === "true",
      missingLiveSecrets: env.INTEGRATION_MODE === "live" ? missingLiveSecrets() : [],
    },
  });
}
