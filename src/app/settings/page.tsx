import { Shell } from "@/components/shell";
import { SettingsForm } from "@/components/settings-form";
import { getStore } from "@/db";
import { getEnv } from "@/lib/env";
import { loadSettings } from "@/settings/load";

export default async function SettingsPage() {
  const settings = await loadSettings(await getStore());
  const env = getEnv();
  return (
    <Shell pathname="/settings">
      <div className="topbar">
        <div>
          <h1>Settings</h1>
          <p className="lede">Thresholds and branding live in the database. DRY_RUN, the kill switch, and ALLOW_MERGE in the environment cannot be weakened here.</p>
        </div>
      </div>
      <p className="banner">
        Env dry-run {env.DRY_RUN}. Kill switch {env.AUTOMATION_KILL_SWITCH}. Allow merge {env.ALLOW_MERGE}. Trace PII {env.TRACE_PII_MODE}.
      </p>
      <SettingsForm initial={settings} />
    </Shell>
  );
}
