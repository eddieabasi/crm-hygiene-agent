# Portal CRM coverage report

Generated: **2026-12-11, 14:43 Africa/Lagos (WAT)**

This report records a portal HubSpot coverage pass for the CRM hygiene app. Dry-run stayed on, so approved writes were recorded and HubSpot values were left unchanged. No secret values are included.

## What was seeded

`scripts/seed-coverage-records.ts` creates or reuses labeled companies and contacts. Rerun with:

```bash
npx tsx scripts/seed-coverage-records.ts
```

The script needs `HUBSPOT_ACCESS_TOKEN` in the environment. It reuses an existing coverage record when the company name or contact email already exists.

| Case | Records | Intended finding |
|---|---|---|
| Duplicate companies | Coverage Acme Inc and Coverage Acme Incorporated, both on `coverage-acme.com` | `duplicate_company` |
| Fuzzy company duplicate | Coverage Northwind Traders and Coverage Northwind Trader | `duplicate_company` |
| Formatting | `  coverage beta labs  `, country `usa`, state `california`; contact `  alice` / `SMITH  ` | `formatting_inconsistency` |
| Domain mismatch | Coverage Beta Labs domain `coverage-beta.com`, website `coverage-beta-site.com` | `domain_mismatch` |
| Missing required field | Coverage Missing Domain has no domain; contact Fields has an empty first name | `missing_required_field` |
| Phone normalization | Rita Lopez `(415) 555-0199`; Coverage Beta Labs `4155552671` | `invalid_phone_format` |
| Unparseable phone | Phil Number `not-a-phone` | `invalid_phone_format` |
| Disposable email | `temp.coverage@mailinator.com` | `invalid_email_format` |
| Duplicate contacts | Jane Coverage and Janet Coverage share a phone; Jane Coverag is a fuzzy name match | `duplicate_contact` |
| Orphan with exact domain | Sam Lee `coverage-orphan.com`, unassociated; Coverage Orphan Target | `orphaned_contact` |
| Ambiguous orphan | Bob Builder against two Acme companies; Harper Lane against two Harbor Labs companies | `orphaned_contact` |
| Lifecycle mismatch | New Lead is `subscriber` while associated with a customer company | `inconsistent_lifecycle` |
| Conflicting company name | Casey Ng company text `Totally Different LLC`, associated with Coverage Acme Inc | `conflicting_values` |
| Clean control | Coverage Clean Co and Clean Record | no hygiene issue expected beyond missing owner |
| Missing owner | Coverage records were created without an owner | `missing_owner` |

## HubSpot limits

- HubSpot rejected the email `not-an-email`, so invalid email syntax cannot be stored on a portal contact. The disposable-domain case covers `invalid_email_format`.
- HubSpot rejects a second contact with the same email (`409`), so exact email duplicates cannot be created. Phone and fuzzy-name duplicates cover `duplicate_contact`.
- `.example` addresses were rejected. Coverage emails use `.com` domains.
- `stale_record` fires only after `staleAfterDays` (default 180). Newly created records are not old enough, and HubSpot last-modified time cannot be backdated through the create API.
- Owner assignment was not exercised against portal owners. The owners API previously returned 403 without `crm.objects.owners.read`.

## Scans

Both scans used portal HubSpot data, dry-run, and the default record limit.

| Run | Started | Status | Findings | Proposals |
|---|---|---|---|---|
| `99de6866-67b3-4e60-885d-7e9ae3e99a35` | 2026-12-11 14:13 WAT | waiting approval | 51 | 51 |
| `30fb24a5-32e4-4a87-9d7d-4e1b83cf14bd` | 2026-12-11 14:28 WAT | waiting approval | 51 | 51 |

The second scan found:

| Issue | Count |
|---|---|
| `missing_owner` | 26 |
| `formatting_inconsistency` | 5 |
| `invalid_phone_format` | 3 |
| `duplicate_company` | 3 |
| `orphaned_contact` | 3 |
| `inconsistent_lifecycle` | 3 |
| `duplicate_contact` | 3 |
| `missing_required_field` | 2 |
| `domain_mismatch` | 1 |
| `conflicting_values` | 1 |
| `invalid_email_format` | 1 |
| `stale_record` | 0 |

## Routing on the second scan

| Outcome | Count | What happened |
|---|---|---|
| `auto_execute` | 3 | Formatting updates for Coverage Beta Labs and Alice Smith, plus the exact-domain association for Sam Lee. Each finished as `dry_run`. |
| `needs_approval` | 8 | Flags and phone updates held for review because confidence stayed below the auto-execute minimum, or severity and risk were medium. |
| `blocked` | 1 | Company merge stayed skipped because merges are disabled. A later approve request was ignored and the proposal stayed `skipped`. |
| `no_action` | 39 | The decision step proposed no write. Those findings were detected and then skipped. |

On this scan, duplicate contacts, duplicate companies other than the blocked merge, lifecycle mismatches, the domain mismatch, conflicting values, and most missing-owner findings were proposed as no action. The first scan queued more of those as flags for approval, so the proposed action depends on the decision step.

## Approval paths on the second scan

| Path | Proposal | Result |
|---|---|---|
| Approve | Contact phone `(415) 555-0199` to `+14155550199` | `dry_run`. Rollback snapshot kept the original phone. |
| Edit and approve | Company phone `4155552671` edited to `+1 415 555 2671` | `dry_run`, `actionVersion` 2. The stored diff shows the edited value. |
| Reject | Flag for phone `not-a-phone` | `rejected`. No action was executed. |
| Approve flag | Missing first name on contact Fields | `executed`. A flag records the review and does not write HubSpot properties. |
| Approve blocked merge | Coverage Acme Inc into Coverage Acme Incorporated | Ignored. Status stayed `skipped`. |

After those decisions, the second run was still `waiting_approval`: 5 `dry_run`, 1 `executed`, 1 `rejected`, 4 `pending_approval`, and 40 `skipped`.

## Dry-run check

Before and after the second-scan decisions, these HubSpot values were unchanged:

- Rita Lopez phone `(415) 555-0199`, last modified `2026-12-11T13:13:48.415Z`
- Coverage Beta Labs name `  coverage beta labs  `, phone `4155552671`, country `usa`, state `california`
- Alice Smith first name `  alice`, last name `SMITH  `, country `usa`, state `new york`
- Sam Lee still had no company association

## First scan

The first scan found the same 51 issues. Approvals made while records were still settling failed with `Record ... changed since the scan` for the contact phone update, the edited Alice formatting update, and the Sam Lee association. The company phone approval on that run finished as `dry_run`. A missing-owner flag was rejected. Two flags finished as `executed`: missing domain on Coverage Missing Domain, and missing owner on Coverage Beta Labs.

The second scan was started after those records had settled, and the approval paths above completed.

## Pages checked

Signed-in pages returned 200 and showed the decided results:

- `/runs/30fb24a5-32e4-4a87-9d7d-4e1b83cf14bd`
- `/approvals`
- `/approvals/prop_a66e4b9f7fd1f607ed82`
- `/approvals/prop_e927544039160d43ba56`
- `/approvals/prop_42533d43bd834226c7dd`
