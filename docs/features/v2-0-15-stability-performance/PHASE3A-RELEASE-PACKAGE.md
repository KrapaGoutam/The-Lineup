# V2.0.15 Phase 3A — Production release authorization package

Status: **CONDITIONAL READY** (2026-12-29). Nothing was applied to Production, `main` is untouched, no Production
deployment was triggered. Evidence outside the repo (encrypted or non-sensitive):
`%LOCALAPPDATA%\TheLineup-PROD-Backups\V2-0-15-RELEASE-20261229\`. Tooling (outside the repo):
`Restaurent\_release-backups\prod-v2015-tooling-2026-12-29\`.

## 1. Identity and baselines (all re-verified live on 2026-12-29)

| Item                         | Value                                                                                                                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code candidate               | `development` `6a7874cc` (PR #375 merge). Exact-head CI of the identical tree (`29e6637`): application, browser-smoke, migrations-and-policies all green               |
| Release candidate            | `development` head carrying this document (docs-only delta; the code tree equals `6a7874cc`). The exact SHA is in the release PR and the final report                  |
| `main`                       | `4927f69f` (V2.0.14, PR #371) — unchanged                                                                                                                              |
| Production deployment        | `dpl_RB21eReqTroLrvs4E1udcriTmSCm`, commit `4927f69f`, READY, rollback candidate                                                                                       |
| Development deployment       | `dpl_68Ry6XNBTPXkeEinHn9PibnsP9k2`, commit `6a7874cc`, READY, headers verified                                                                                         |
| PROD ledger                  | **108**, head `20261228090000` (read-only, twice: before the backup and after)                                                                                         |
| DEV ledger                   | **110**, head `20261230090000`                                                                                                                                         |
| Dependencies                 | `package.json` and `package-lock.json` are **identical** between `main` and `development` (no dependency change in this release)                                       |
| Release diff vs `main`       | 71 files, +2,965 / −347: Tasks/History data readers and bundle action, deadline/verified-user/proxy hardening, Allocation scoped refresh, headers, 2 migrations, tests |
| Pending migrations on `main` | exactly two (checked by `git diff origin/main origin/development -- supabase/migrations`)                                                                              |

## 2. Pending Production migration manifest (108 → 110)

| #   | File                                                     | SHA-256                                                                                                 |
| --- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | `20261229090000_v2_0_15_read_path_indexes.sql`           | `21dad377595cd978eedd952130d893b9942baedfbc8ad3779d952bc1c66ae326`                                      |
| 2   | `20261230090000_v2_0_15_tasks_rls_single_level_eval.sql` | `da5ac2a15bf283222fdbb850ddabb4ac523e5da37366d715824ce9729a643200` (matches the Phase 2 approved value) |

Migration 1 adds two additive indexes (`tasks_completed_history_idx`, `audit_events_entity_idx`). Migration 2 is
RLS/helper-function only (`tasks_select` policy, two new definer helpers, two function bodies replaced); no table,
column, grant on existing objects, data or write path changes. Neither registers a scheduler.

## 3. Fresh encrypted Production backup

- Guard: project `ftadewtkjlaotfdvtjcv`, `LINEUP_EXPECTED_LEDGER=108`, `LINEUP_EXPECTED_LATEST=20261228090000` (the exporter
  refuses to run without them), read-only Management API endpoint, single-statement snapshot.
- File: `...\TheLineup-PROD-Backups\V2-0-15-RELEASE-20261229\prod-20261229T192035Z.zip.dpapi` (owner-only ACL, Windows DPAPI
  CurrentUser). Snapshot `2026-12-29 19:20:09Z`. 810,950 bytes encrypted.
- Encrypted SHA-256 `091e857b0dd78834ae9cdef071c6cf060ffb18e8f6a47881831544bf99f4b89b`; bundle SHA-256
  `11cef45873cb166deeddac5ab3426ea7230e33f602a47319edfb97874bfece5b` (8,039,530 bytes). Round trip and re-decryption verified.
- Coverage: 119 data tables (10,008 rows) + 10 count-only tables; 0 drift during export. Re-check after the whole
  rehearsal: **zero data-table drift**; only `cron.job_run_details` (count-only) moved 739 → 749 (the live 5-minute job).
- Known limits of a logical backup (not claimed as full recoverability): Storage object **bytes** (1 bucket / 76 objects
  are counted, not captured), platform-managed settings, environment secrets, custom role passwords and some auth
  sub-tables (25 empty feature tables listed in `verify-backup` output). Only decryptable by this Windows user/profile.
  Recovery point for the release is this backup plus Supabase's platform backups (plan-dependent, not verified here).

## 4. Isolated restore (container `lineup-v2015-prod-rehearsal-20261229`: network none, 0 published ports, tmpfs)

- Replayed the first 108 migration files (80 s); the Production ledger equals the file tree (4 comment-stripped ledger
  statements from Sept 2026 are the known benign difference).
- Data: 118 tables / 10,005 rows loaded; **0 fingerprint mismatches** and **row-level JSON equality on every table**
  (`restore-verify-rowlevel.json`); 377 foreign keys, **0 orphans**.
- Catalog identical (tables, columns, constraints, indexes, policies, triggers, ACLs, enums, views, extensions) except five
  platform-managed items present in the platform and not in the local image: `realtime.messages` publication, `realtime`
  schema/default ACL owner mapping, roles `cli_login_postgres` and `supabase_realtime_admin`, a comment-only difference in
  `seed_canonical_floor_layout`.
- `cron.job`: Production has 3 jobs, the replay 2. Job 3 (`kiosk_auto_clock_out`) is created by an owner RPC, not a migration;
  it was deliberately not recreated and all local cron jobs were deactivated (no scheduled execution in the isolated DB).
  Both migrations were then proven not to touch `cron.job` (before/after equal).

## 5. Consolidated migration rehearsal (108 → 109 → 110, intended order)

- Both files applied by SHA with ledger rows: ledger **110**, equals the file tree; each step ~0.5 s.
- No original column of any of the 113 public tables changed, **0 row-count changes**, RLS on for all 113 tables, 0 `anon`
  table grants, 0 FK orphans, business counts unchanged (12 profiles, 13 memberships, 2 organizations/locations, 14 module
  configs, 13 credentials).
- Catalog diff pre → post is exactly: +2 indexes (valid, ready), `tasks_select` changed, +`tasks_caller_levels()`, +`tasks_caller_assigned(uuid)`, `tasks_can_view` and `tasks_is_manager(uuid,uuid)` bodies changed. Table/column ACLs and
  cron jobs unchanged.
- New helpers: SECURITY DEFINER, STABLE, `search_path=""`, owner `postgres`, ACL `postgres + authenticated` only (no public,
  no anon). `tasks_is_assignee` still not executable by `authenticated`. Restrictive `tasks_module_enforcement` intact.
- **Authorization equivalence on the restored Production schema and data** (synthetic live session per user, rolled back):
  12 users × 173 tasks = 2,076 pairs; `tasks_can_view`, `tasks_is_manager` and the real `tasks_select` policy as
  `authenticated` equal the old oracle: **0 mismatches** each (1,165 visible pairs, 7 users with visibility, 3 managers).
  Reused evidence: 19,950 pairs on restored DEV data and 9,900 hosted pairs (Phase 2). No identities are recorded.
- Financial/Attendance/Payroll/Tips: no table content or schema of those modules changes (table content projection equal for
  all 113 public tables); calculations cannot differ.

## 6. Recovery rehearsal (all inside the isolated restore)

| Scenario                                           | Result                                                                                                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Failure during migration 1                         | Injected `1/0` in the same transaction: error, ledger stays 108, no index, no open transaction                                                                                 |
| Failure during migration 2 (state 109)             | Injected failure: ledger stays 109, no helper, old policy intact, indexes intact                                                                                               |
| Post-deploy authorization regression → DB rollback | `rollback-full.sql` (old bodies taken from the Production pre-state catalog): catalog diff against the pre-snapshot is **empty**, ledger back to 108                           |
| Forward re-apply after rollback                    | Result identical to the first 110 state (catalog diff empty)                                                                                                                   |
| Deployment failure after migrations                | Production app (`main`) needs no new object and the old policy semantics equal the new ones (section 7): leave schema at 110, promote the previous deployment or fix forward   |
| App rollback while the new schema remains          | Vercel rollback to `dpl_RB21eReq…` (rollback candidate). The V2.0.14 app on schema 110: no signature, column or grant it uses changed; decision equivalence proven (section 5) |

Rollback SQL (single transaction; run only on owner instruction):

```sql
begin;
-- restore previous bodies (pg_get_functiondef of the Production pre-state)
create or replace function private.tasks_is_manager(p_organization_id uuid, p_location_id uuid) returns boolean language sql stable security definer set search_path to '' as $f$
  select private.tasks_can_access_location(p_organization_id, p_location_id)
    and private.tasks_profile_level(p_organization_id, p_location_id, (select auth.uid())) >= 2; $f$;
create or replace function private.tasks_can_view(p_task_id uuid) returns boolean language sql stable security definer set search_path to '' as $f$
  select exists (select 1 from public.tasks t where t.id = p_task_id
    and private.tasks_can_access_location(t.organization_id, t.location_id)
    and (private.tasks_is_manager(t.organization_id, t.location_id) or t.kind <> 'task'
      or t.assignment_mode in ('all_team', 'anyone') or private.tasks_is_assignee(t.id))); $f$;
alter policy tasks_select on public.tasks using (private.tasks_can_view(id));
drop function private.tasks_caller_levels(); drop function private.tasks_caller_assigned(uuid);
drop index public.tasks_completed_history_idx; drop index public.audit_events_entity_idx;
delete from supabase_migrations.schema_migrations where version in ('20261229090000','20261230090000');
commit;
```

The tested file is `rollback-full.sql` in the evidence folder (SHA-256 prefix `52a88dc3f0fecc19`). Index drops are only needed for a full
revert; leaving the indexes is harmless.

## 7. Application / database compatibility and ordering

- **New app on the old schema (108):** compatible. The release references no new table, column, function or RPC (the five
  Tasks sweep RPCs are now called through one loop but all exist in `main`'s migrations); the new indexes and helpers are
  performance only. History would only be slower.
- **Old app (V2.0.14) on the new schema (110):** compatible. Migration 2 keeps every decision of the old policy (proof above),
  changes no signature and no grant on an existing object, and the old write RPCs call the same two replaced functions with
  identical decisions.
- Therefore either order is safe. **Recommended order: migrations first, then merge to `main` (Vercel Production build).**
  Reasons: it is the proven V2.0.13/V2.0.14 route, the app then lands on its intended schema, and the second step
  (rollback of the app) never needs the database. Do not rely on the `deploy-migrations` workflow (it runs from `main` only
  and was stale in V2.0.14); with the ledger already at 110 a `db push` finds nothing pending.

## 8. Existing scheduler and V2.0.14 behaviour preserved (read-only Production metadata, 2026-12-29 19:xx UTC)

- `cron.job`: `table_rotation_board_events_retention` (03:00), `table_allocation_records_retention` (03:30) and
  `kiosk_auto_clock_out` (`*/5 * * * *`, command `select private.kiosk_auto_clock_out_run('cron');`), all **active**.
  The owner granted approvals 3 and 4 on 2026-12-27 (STATUS.md), so the job is registered
  and the global switch is **ON** (`updated_at 2026-12-27 16:44:34Z`).
- Workspace settings rows: **0** (no workspace enabled), items 0. Scheduler history: 598 `succeeded` runs for job 3 up to
  19:15Z, **0 failed** across all jobs; each tick is a no-op because no workspace is enabled.
- The release neither reads nor writes any of these objects (rehearsal: `cron.job` unchanged, all kiosk/attendance/payroll
  table contents unchanged). Employee kiosk binding, manager kiosk boundaries, Attendance corrections and Payroll-month
  protections have unchanged code and schema; their suites pass (section 9).
- Do not enable/disable any workspace, change schedules or trigger a run as part of this release.

## 9. Remaining regression coverage (this phase)

Distinction kept: WebKit ≠ Safari, axe ≠ screen reader, emulation ≠ physical device. **No** Safari, screen-reader or
physical-device testing was performed.

- **Demo-mode production build, Playwright matrix** (`playwright.release.config.ts`, untracked; same 368-test suite in four
  projects): desktop Chromium **368/368**, host-tablet (WebKit, iPad) **367 passed + 1 skipped**, server-mobile (Pixel 7)
  **360 passed + 7 skipped + 1 failed**, Firefox 155 desktop **367 passed + 1 failed**. Total 1,462 passed, 8 skipped, 2 failed.
  - `recipes-editor › dirty Cancel keeps edits…` (server-mobile, `page.goBack()` with the dialog): **also fails on a build of
    `main` `4927f69f`** and Recipes source is byte-identical between `main` and `development`: pre-existing, not a regression
    (CI runs desktop only).
  - `dashboard › numeric keypad visibility follows pointer type` on Firefox: the test derives "fine pointer" from the Playwright
    project name `desktop`; it **passes** under a Firefox project named `desktop`. Harness artifact.
- **Local disposable stack, fresh 110-migration replay:** pgTAP **103 files / 4,673 assertions PASS**. Real-JWT suites, one file
  per clean `db reset` (the suite expects a clean DB): module-enforcement 15, tasks-location 17, tasks-v2-013 7,
  chore-wheel-v2-013 10, chore-wheel-v2-013-c 15, tips-location 8, tips-editable 8, tips-final-security 10, kiosk-authority 7,
  kiosk-revoked-device-lifecycle 8, attendance-native-payroll 12, payroll-location 44, schedule-location 10,
  inventory-recipes-location 17, combined-reporting 28, v2-009-b3-personal-pin 7, v2-009-b5-universal-pin 10: **all pass**.
  Not run / not applicable: `allocation-overall-module`, `controlled-integration-matrix` (hosted-DEV-only harness),
  `team-set-member-active` (hard-wired to port 54321), and three historical migration-rehearsal suites (older releases,
  they assume an unpolluted ledger-88/91/payroll state). These are stated limits.
- **Real-mode kiosk UI** (`playwright.kiosk-local.config.ts`, real Auth cookies, local stack): **30/30** on desktop, WebKit
  tablet and mobile: location-only manager Kiosks entry and pairing, stale-page revoke guard, deactivation revoking authority
  on an open page, PIN management lifecycle with employee isolation and **employee kiosk PIN sign-in / clock-in**,
  attendance management, automatic clock-out. (First attempts failed only on my harness env: missing
  `KIOSK_SESSION_SECRET`/pepper/opt-in; one stale-page test timed out once and passed on rerun.)
- Not rerun (no source change since valid evidence, or not release-relevant): other per-module `playwright.*-local` configs
  (allocation, attendance-local, payroll, schedule, tips, tasks, rolematrix) — their server-side behaviour is covered by the
  real-JWT files above; recorded as a limitation, not as completed.

## 10. Module-disabled enforcement (not hosted; isolated)

Both hosted projects are in `staged` mode (PROD `module_enforcement_settings.mode = staged`, DEV `staged`); switching
enforcement is environment-wide and **was not done**. Verification is **isolated local stack + database tests**:
`module-enforcement.local.test.ts` (15, including activation to ACTIVE, enabled vs disabled module access, direct RPC
denial, restore to STAGED), the ACTIVE blocks in `tasks-location` and `tips-location` (ACTIVE Enabled/Disabled for every
Overall tier), pgTAP `0100` (52: restrictive policy AND, tenant isolation, ownership/management authority) and pgTAP module
suites. Hosted: only the staged behaviour (module gating of navigation on the synthetic org: Allocation hidden until its
config row exists, Tasks/Bar Inventory per config) was observed. **Production is staged**, so ACTIVE enforcement is not part
of this release's Production behaviour.

## 11. F-04 hosted acceptance — PARTIAL (not claimed complete)

- Done: unit tests (3) for the scoped Allocation refresh and its full-refresh fallback; consumer map (Phase 2); on hosted DEV
  with real sessions on the Development deployment: a manager, a server and a second-location manager of the synthetic org
  opened Allocation (module temporarily enabled on both synthetic locations and **restored exactly**: final config equals the
  recorded original), cross-location isolation of navigation held.
- Not done: the Allocation mutation → live refresh → Dashboard dine-in consistency walk on hosted DEV. The synthetic
  organisation has no floor layout or roster (the canonical layout seeds only for the owner's organisation), and the
  legacy real-mode UI spec still targets the retired "Restaurant passcode" login. So there is **no hosted measurement of
  request-count reduction**. Only the Allocation Realtime/refocus path changed (mutation paths, stale/conflict fallbacks and
  the page loader are unchanged). The complete per-tab context-loading architecture is **not** implemented.
- Recommendation: owner Production smoke of Table Allocation (assign a table in one session, observe a second) after deployment.

## 12. F-07 / F-08 disposition

F-07: the 500-task active snapshot requests 501, slices and shows a notice (2 tests); History feeds use exact-count paging;
events (400) and checklist items (2,000) remain bounds (partial). Keyset pagination redesign **outstanding**. F-08: the five
sweeps measured 19/4/6/3/4 ms cold and ~1.5 ms idempotent, already parallel; no scheduler needed and none added. No Tasks
functionality was added.

## 13. Security

- `npm audit` on the exact lockfile (SHA-256 prefix `83b7ee39`, unchanged vs `main`): 0 vulnerabilities (all and production-only).
  This does not prove the application is vulnerability-free.
- Headers on the Development deployment: nosniff, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy`, HSTS. Production currently serves HSTS only (headers arrive with this release). CSP deferred: see section 16.
- RLS/grants: all 113 public tables RLS on, 0 anon table grants (Production live read and the rehearsal); new helpers have no
  anon/public execute; `tasks_is_assignee` unexposed; restrictive module policy intact; 0 mismatches in the 2,076-pair run.
- Logging: perf trace logs only operation, outcome and durations; new `console.error` lines log fixed labels or Supabase
  error objects (code/message), no tokens or payloads. `check-nonprod-env --scan .next` passes (no Production ref in non-prod
  bundles). No `NEXT_PUBLIC`/secret additions in the diff.
- Session protections: `getVerifiedUser` memo is per-request, keyed by access token, not cached on failure; kiosk employee
  and manager session suites pass (30/30 UI, 7 + 8 real-JWT). Attendance/Payroll safeguards: unchanged code and schema, suites
  pass. No new release-blocking security finding.

## 14. Performance (what is measured, and not combined)

- Reused (Phase 2): hosted RLS read 280–333 ms → ~30 ms (database layer); History client consolidation median 1,554 ms → 1,059 ms
  (client layer, n=10 per side). These are separate; no end-to-end figure is claimed. Chore-snapshot-in-bundle was slower and
  stays reverted.
- New, Development deployment, real session (retained synthetic fixture, 5 samples, desktop Chromium, remote DEV): initial
  workspace ready median 1.86 s (1.73–3.32 s); TTFB 0.66 s; FCP 0.83 s; **LCP 1.67 s**; **CLS 0.006**; interaction duration max
  104–112 ms (an INP proxy: the worst single interaction event of a short scripted session, not field INP); 25 requests,
  ~786 KB per cold load. Tab switches (network-quiet latency, not paint): History 132 ms, All Tasks 142 ms, Chore Wheel 412 ms
  medians, one request each. Bar Inventory navigation was not reachable from this fixture and is **not measured**.
- Bounded concurrency (hosted DEV, real sessions, read-only count queries): 250 requests at concurrency 5 and 20 for a manager
  and a staff session: **0 errors**, consistent results; p50/p95 330/419 ms (5) and ~695/830 ms (20). Not a load test.
- Redis/extra caching: not warranted (Phase 2 assessment stands). No monitoring dependency added.

## 15. Readiness checklist reconciliation

- **Completed and verified:** bounded waits and recovery (hosted 9/9), exact-count paging (F-02), Tasks load parallelisation
  (F-03 partial, see below), two indexes, Tasks RLS single-level evaluation, History bundle, F-07 notice, baseline headers,
  verified-user memo (F-06 code), dependency audit, Production backup + restore + rehearsal + recovery, kiosk UI and
  real-JWT suites, module enforcement (isolated), cross-browser demo matrix.
- **Existing platform capability:** CDN/compression, autoscaling, pooler, httpOnly cookies, backups (plan-dependent, unverified).
- **Partial:** F-03 (sweeps still run on read, measured cheap); F-04 (scoped Allocation refresh only; hosted walk not done);
  F-05 (two dynamic imports); F-01 (read-only waits reviewed by pattern; mutations intentionally untimed); F-07/F-08 caps.
- **Deferred with reason:** CSP, RUM/SLO/alerting, keyset pagination, request-count measurement for F-04/F-06, per-tab context
  architecture.
- **Not applicable:** `next/image`, search debounce on audited paths, Redis.
- **Release-blocking:** none found. The items needing owner acceptance are in section 16.

## 16. Residual risks and remaining technical debt (owner acceptance)

1. Original intermittent session freeze: **root cause UNVERIFIED**; equivalent hung-picker failure reproduced and resolved;
   indefinite waits mitigated; hosted recovery verified; owner capture procedure available.
2. Hosted F-04 acceptance not completed (section 11); no hosted measurement of request-count reduction; F-06 Auth-server
   request reduction unmeasured.
3. No Safari, VoiceOver/NVDA, physical-device or physical-printer testing; WebKit and axe are not substitutes.
4. Remaining History open-time snapshot queue (3–4 s tail in ~3 of 10 opens), per-tab context loading, task result caps.
5. CSP: a **separately controlled enhancement** — report-only deployment first, nonce compatibility with Next.js inline
   bootstrap scripts, then enforce; not part of this release.
6. Expanded Core Web Vitals/RUM, SLOs, alerting and representative load testing are not in place (no new dependency was added).
7. Logical-backup limits (section 3); Supabase platform backup/PITR for Production is not verified here.
8. Pre-existing browser test failure on mobile (recipes cancel with back navigation) on both `main` and the candidate.
9. No GitHub issue titled V2.0.15 was found by search (V2.0.14's #366 is closed); the version-level issue should be located
   or created by the owner; this phase did not close or create any issue.

## 17. Production execution procedure (proposed; each step needs explicit owner approval)

Preconditions: owner approves; `origin/main` still `4927f69f`; `development` equals the release SHA; Production ledger 108 and
no drift (`verify-backup.ps1` shows no data-table change).

1. `node apply-prod-v2015.mjs plan` then `verify` (read-only; pins the release SHA and both file hashes).
2. `RELEASE_CONFIRM_PROD=ftadewtkjlaotfdvtjcv node apply-prod-v2015.mjs apply 1`, then `node step-check.mjs 1` (indexes valid,
   ledger 109, cron unchanged, rls_off 0, anon grants 0).
3. `... apply 2`, then `node step-check.mjs 2` (helpers/ACLs/policy, ledger 110).
4. Merge the release PR (`development → main`, merge commit) → Vercel builds Production. Confirm the deployment is READY and
   the commit is the release SHA.
5. Smoke (below) and monitoring. Keep `dpl_RB21eReq…` as the rollback target.

Stop conditions: a guard fails, ledger differs, step check false, or a smoke check fails → do not continue; use section 6.

## 18. Production smoke-test plan

Unauthenticated: `/` 200 with the four security headers; `/login` flows render. Authenticated (owner, manager, staff, kiosk
employee): workspace opens without a hang; location picker; Tasks load; Tasks → History opens with rows and no console
errors; manager sees all tasks, staff only own/all-team; module navigation; Table Allocation assign and see it live in a
second session; Attendance/kiosk PIN sign-in and clock-in/out of a test shift (owner decision, uses real data); Payroll opens;
confirm `kiosk_auto_clock_out` still runs `succeeded` and no workspace becomes enabled.

## 19. Monitoring plan (no new vendor)

First 24 h: Vercel runtime errors and logs (note Hobby logs keep ~1 h), `get_runtime_errors` after deploy and at +1 h/+24 h;
Supabase Auth/API logs for 401/42501/`permission denied` spikes on `tasks`; `cron.job_run_details` for job 3 (status
`succeeded`, ~12/h); the `evt: perf` History bundle trace (`totalMs`) against the 1.5 s p95 target; owner reports.

## 20. Roadmap preserved

V2.0.15 Performance, Stability and Production Readiness → V2.0.16 Application-wide Premium UI/UX Revamp → V2.0.17 Tasks
Lifecycle and UX Enhancements → V2.0.18 Reporting Center (SHELVED). Nothing from V2.0.16/17 was started.
