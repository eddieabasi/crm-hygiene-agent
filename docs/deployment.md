# Deployment

## Vercel

1. Import the GitHub repository. Framework preset: Next.js. Node.js 22.
2. Set environment variables per environment. Preview should use `INTEGRATION_MODE=mock` or a HubSpot sandbox, and `DRY_RUN=true`.
3. Create a Postgres database (Neon via the Vercel Marketplace works). Use the pooled connection string in `DATABASE_URL`.
4. Run migrations as a release step, not on cold start: `npm run db:setup`. That applies `drizzle/` and creates LangGraph checkpoint tables.
5. Deploy. `vercel.json` sets `maxDuration` on the run, continuation, cron, and trace stream routes, and two schedules:
   - `0 6 * * *` GET `/api/cron/hygiene-scan`
   - `*/15 * * * *` GET `/api/cron/continue` (Hobby's shortest practical interval once jitter is included)
6. Schedules are the current Vercel configuration. Legacy `crons` still work, but this project uses `schedules` with an explicit GET path. Vercel sends `Authorization: Bearer $CRON_SECRET` when that variable is set. The routes reject any other caller.
7. After deploy, `GET /api/health` should return `ok: true` without echoing secrets.

Long scans do not rely on one request. The runner checkpoints the cursor and `POST /api/jobs/continue` (Bearer `INTERNAL_JOB_SECRET`) resumes `queued` or `running` runs. The 15-minute schedule is the safety net if a self-invocation is dropped.

## Key rotation

- HubSpot: create a new private-app token, update `HUBSPOT_ACCESS_TOKEN`, redeploy, then revoke the old token.
- Notion and Slack: rotate the internal integration secret or bot token the same way. Slack signing secret changes require updating `SLACK_SIGNING_SECRET` before Slack retries fail.
- Resend: roll the API key and confirm the sender domain.
- `AUTH_SECRET`, `CRON_SECRET`, and `INTERNAL_JOB_SECRET`: generate new values, redeploy, and expect existing dashboard sessions to end.

## Local production build

```bash
INTEGRATION_MODE=mock npm run build
npm start
```

The build does not need third-party secrets.
