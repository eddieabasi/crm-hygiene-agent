# Policy

Policy version `2026.1` is deterministic. The decision agent proposes an action. The policy engine then returns `auto_execute`, `needs_approval`, `blocked`, or `no_action`, and stores every rule result.

## Auto-execute

All of these must be true:

- Confidence is at least `AUTO_EXECUTE_MIN_CONFIDENCE` (default 0.90) after calibration.
- Severity is `low` and risk is `low`.
- The action is on the allowlist: `update_properties` for formatting, phone normalization, or domain mismatch; `associate` only when the match is `exact_domain`; or `flag` (no CRM write).
- The record has not changed since the scan.
- The action is not a merge, delete, owner reassignment, or a change to `lifecyclestage`, `hubspot_owner_id`, or `email`.
- The kill switch is off and the action type is allowed. Merges require `ALLOW_MERGE=true`. Deletes stay disabled.

Dry-run does not change the routing outcome. It stops the executor from calling HubSpot. The action result status is `dry_run`. `DRY_RUN=true` in the environment forces dry-run even if the dashboard tries to turn it off.

## Needs approval

Everything actionable that failed an auto-execute rule, including medium or high severity, weak confidence, fuzzy association, stale-record tasks, lifecycle changes, and owner assignment.

## Blocked

The kill switch is on, the action is a merge while merges are disabled, or the action is a delete.

## Calibration

Code caps model confidence: 0.50 with no cited evidence, 0.70 on a protected field, 0.40 if the record changed after the scan. Suggested values come from detectors (normalization, the associated company name, an exact domain match, or `defaultOwnerId`). A model cannot substitute its own field values.

## Approval

Approvals expire after `APPROVAL_EXPIRY_DAYS` (default 7). A second decision is ignored once the proposal is no longer `pending_approval`. An edit changes only the `after` value, bumps `actionVersion`, rebuilds the idempotency key, and re-runs policy. The executor re-reads the record and refuses to write if `hs_lastmodifieddate` or a `before` value moved. The previous values are stored as `rollbackSnapshot`.
