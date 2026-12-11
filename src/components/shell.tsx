import type { ReactNode } from "react";
import Link from "next/link";
import { getEnv, integrationFlags } from "@/lib/env";
import { currentUser } from "@/lib/auth";
import { loadSettings } from "@/settings/load";
import { getStore } from "@/db";

const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/runs", label: "Runs" },
  { href: "/approvals", label: "Approvals" },
  { href: "/settings", label: "Settings" },
];

export async function Shell({ children, pathname }: { children: ReactNode; pathname: string }) {
  const user = await currentUser();
  const env = getEnv();
  const flags = integrationFlags(env);
  let dryRun = env.DRY_RUN === "true";
  let kill = env.AUTOMATION_KILL_SWITCH === "true";
  try {
    const settings = await loadSettings(await getStore());
    dryRun = settings.dryRun;
    kill = settings.killSwitch;
  } catch {
    dryRun = true;
  }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <strong>CRM Hygiene</strong>
          <span>HubSpot agent</span>
        </div>
        <nav className="nav" aria-label="Primary">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="side-note">
          <span className="status-chip">{flags.mode === "mock" ? "Fixture mode" : "Connected services"}</span>
          <span className={dryRun ? "status-chip warn" : "status-chip"}>{dryRun ? "Dry-run on" : "Dry-run off"}</span>
          <span className={kill ? "status-chip bad" : "status-chip"}>{kill ? "Kill switch on" : "Kill switch off"}</span>
          {user ? <span className="side-email">{user.email}</span> : null}
          {user ? (
            <form action="/api/auth/logout" method="post">
              <button className="btn secondary" type="submit">Sign out</button>
            </form>
          ) : null}
        </div>
      </aside>
      <div className="main" id="main">
        {flags.mode === "mock" ? (
          <div className="banner" role="status">
            Fixture mode is on. HubSpot, Notion, Slack, email, and the model use local stand-ins unless credentials are set and INTEGRATION_MODE=live.
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
