# CRM Hygiene Agent — smoke & test report

Generated: **2026-12-10, 17:12 Africa/Lagos (WAT)** · ISO `2026-12-10T16:12:26Z`

This report combines:

1. Live Cloud Agent verification ([Live secrets boot verify](https://cursor.com/agents/bc-fa883c44-92d4-5bdd-8b42-78d7df18ad88)) with Runtime Secrets injected
2. Parent-agent local unit/typecheck runs on branch `cursor/cloud-agent-1796912585662-6173c`

No secret values are included.

---

## Summary

| Check | Result |
|---|---|
| Runtime secrets (live agent) | **19/19 set** |
| `GET /api/health` (live) | **200** · `mode: live` · vendors live · `dryRun: true` |
| Dry live scans | **2 completed** · 4 findings each · 0 writes |
| `npm test` (live agent) | **11 files / 45 tests passed** (8.47s) |
| `npm test` (this VM) | **11 files / 45 tests passed** (6.96s) |
| `npm run typecheck` | **PASS** (both VMs) |
| HubSpot writes | **None** (`DRY_RUN=true`) |

---

## Live agent — health

```json
{
  "ok": true,
  "mode": "live",
  "checks": {
    "database": "ok",
    "hubspot": "live",
    "notion": "live",
    "slack": "live",
    "email": "live",
    "llm": "live",
    "dryRun": true,
    "killSwitch": false,
    "missingLiveSecrets": []
  }
}
```

---

## Live agent — API smoke

Auth used a minted session from `AUTH_SECRET` + `ADMIN_EMAIL` (no plaintext admin password in env). Form login was not used.

| Method | Path | Status | Body summary |
|--------|------|--------|--------------|
| GET | `/api/health` | **200** | `ok:true`, `mode:live`, all integrations live, `dryRun:true` |
| GET | `/api/runs` | **200** | Authenticated list; includes completed dry runs |
| GET | `/api/runs/a9cad9e5-3325-4b83-b1b9-4569cea5c2e4` | **200** | `status:completed`, `dryRun:true`; findings/proposals present |
| GET | `/api/approvals` | **200** | Proposals returned (`missing_owner`, `formatting_inconsistency`); dry-run / skipped actions |
| POST | `/api/runs` `{"dryRun":true,"scope":{"maxRecords":25}}` | **202** | Created `27caefcc-eaed-43d3-ba99-c98e8361eed0` |
| GET | `/api/runs/27caefcc-eaed-43d3-ba99-c98e8361eed0` | **200** | Final `status:completed`, `dryRun:true` |

---

## Dry live scan results

### Run `a9cad9e5-3325-4b83-b1b9-4569cea5c2e4`

| Metric | Value |
|---|---|
| Status | `completed` |
| dryRun | `true` |
| Findings | **4** |
| Proposals | **4** |
| Skipped | **4** |
| autoExecuted | **0** |
| failed | **0** |
| byIssueType | `missing_owner: 2`, `formatting_inconsistency: 2` |

### Run `27caefcc-eaed-43d3-ba99-c98e8361eed0`

| Metric | Value |
|---|---|
| Status | `completed` |
| dryRun | `true` |
| Findings | **4** |
| Proposals | **4** |
| Skipped | **4** |
| autoExecuted | **0** |
| failed | **0** |
| byIssueType | `missing_owner: 2`, `formatting_inconsistency: 2` |
| Summary | Hygiene scan found 4 issues: 2 missing_owner and 2 formatting_inconsistency. |

---

## Automated tests

### Live agent

```
npm test
 Test Files  11 passed (11)
      Tests  45 passed (45)
   Duration  8.47s

npm run typecheck
 exit 0
```

### This Cloud Agent VM (parent)

```
npm test
 Test Files  11 passed (11)
      Tests  45 passed (45)
   Duration  6.96s

npm run typecheck
 exit 0
```

Local `/api/health` on the parent VM remains **mock** (secrets inject on boot of the environment-backed agent only):

```json
{
  "ok": true,
  "mode": "mock",
  "checks": {
    "database": "memory",
    "hubspot": "mock",
    "notion": "mock",
    "slack": "mock",
    "email": "mock",
    "llm": "mock",
    "dryRun": true,
    "killSwitch": false,
    "missingLiveSecrets": []
  }
}
```

---

## Postman

In Postman workspace **My Workspace**:

- Environment: **CRM Hygiene Local** (`baseUrl=http://127.0.0.1:3000`)
- Collection: **CRM Hygiene Agent** — Health, Login, List runs, Start hygiene scan

Point `baseUrl` at a reachable host for the live agent (or a Vercel deploy). Update `adminPassword` to the plaintext that matches `ADMIN_PASSWORD_HASH` — `dev-admin-password` only works in mock mode with an empty hash.

---

## Blockers / notes

- None for smoke verification.
- Transient on live agent: missing `node_modules` after reboot; fixed with `npm ci` before re-smoke.
- Dashboard form login against live secrets requires the real admin password (hash-only in Runtime Secrets).

---

## Related links

- Live agent: https://cursor.com/agents/bc-fa883c44-92d4-5bdd-8b42-78d7df18ad88
- Login/auth UX PR: https://github.com/eddieabasi/crm-hygiene-agent/pull/2
