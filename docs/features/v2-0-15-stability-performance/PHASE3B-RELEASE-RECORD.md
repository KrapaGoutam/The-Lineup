# V2.0.15 Phase 3B - Production release record (2026-12-29)

Status: **RELEASED** (database and application). Owner authenticated smoke pending. Authority: owner Phase 3B approval for candidate `a4cd1dba35bb7abbd51a8640d7249dee8409c0da`. Package and evidence: `PHASE3A-RELEASE-PACKAGE.md`.

## Final identities

| Item                  | Value                                                                      |
| --------------------- | -------------------------------------------------------------------------- |
| Production project    | `ftadewtkjlaotfdvtjcv`                                                     |
| Main before / after   | `4927f69f` / `56b91b5bb8ba2a6700afc3d2634d444442995408` (merge of PR #376) |
| Development           | `a4cd1dba35bb7abbd51a8640d7249dee8409c0da` (main tree identical)           |
| PR #376               | merged 2026-12-29 21:12Z, merge commit, head matched by `--match-head`     |
| Production deployment | `dpl_9KrzBjLGgm9ZmEUEVLNQJXLBoScQ`, READY, commit `56b91b5b`               |
| Rollback target (app) | `dpl_RB21eReqTroLrvs4E1udcriTmSCm` (main `4927f69f`), compatible with 110  |
| PROD ledger           | 108 -> 109 -> 110 (head `20261230090000`, no duplicates)                   |
| DEV ledger            | 110 (unchanged)                                                            |
| Dependency change     | none (`package.json` and lockfile identical to main)                       |

## Order and evidence

1. Preflight (read-only): main/dev/PR head SHAs, CI green on the exact head, mergeable, both SHA-256 values re-verified, PROD ledger 108 / DEV 110, backup decrypt and receipt checksums re-verified (ACL owner-only), Production deployment on `4927f69f`, scheduler state read.
2. Recovery point: Phase 3A encrypted backup (snapshot 2026-12-29 19:20Z, about 2 hours old at apply; zero data-table drift measured after export) accepted. Not covered: Storage object bytes, platform settings and secrets, some auth sub-tables.
3. Migration 1 `20261229090000_v2_0_15_read_path_indexes.sql` (SHA-256 `21dad377595cd978eedd952130d893b9942baedfbc8ad3779d952bc1c66ae326`): HTTP 201, ledger 109, both indexes valid and ready.
4. Migration 2 `20261230090000_v2_0_15_tasks_rls_single_level_eval.sql` (SHA-256 `da5ac2a15bf283222fdbb850ddabb4ac523e5da37366d715824ce9729a643200`): HTTP 201, ledger 110.
5. Read-only catalog verification on Production: helpers `tasks_caller_levels()` and `tasks_caller_assigned(uuid)` are SECURITY DEFINER, STABLE, owner postgres, `search_path=""`, ACL postgres plus authenticated only; `tasks_is_assignee` still not executable by authenticated; anon execute none; `tasks_select` uses the new helpers; restrictive `tasks_module_enforcement` present once; RLS disabled on no public table; anon table grants 0. (The `public_exec_new_helpers` probe in `post2.sql` is a known false positive: its pattern matches `postgres=X/`.)
6. Not repeated on Production: the 2,076-pair authorization equivalence (rehearsal on restored Production data, 0 mismatches). Role impersonation is not permitted through the read-only Management API, and no synthetic Production users or tasks were created.
7. Merge and deployment: PR #376 marked ready and merged; main tree equals development tree; one Production deployment started by the merge (none triggered manually), READY in about one minute.

## Production smoke (unauthenticated, nondestructive)

`/` 200, `/kiosk` 200, `/reporting` 200, `/system-administration/organizations` 200, `/kiosk/manage` 307 to `/kiosk`, `/auth/enroll` 307 to `/`. Security headers present: HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy. Vercel runtime errors since the merge: none. TTFB 0.2-0.4 s on these routes (single requests, not a benchmark).

## Scheduler and business configuration preserved

Jobs 1-3 active with unchanged schedules (`kiosk_auto_clock_out` `*/5 * * * *`); global switch still enabled; no workspace, policy, job or retention change was made. The job ran naturally after the release (last run 21:15Z, run count 621 -> 622, no failed rows). Module enforcement mode left unchanged (staged).

## Not done (owner steps, accepted limitations unchanged)

- Authenticated Production smoke was not run (no Production credentials were used). Suggested checklist: sign in; pick organization and location; open Dashboard, Tasks, History, Chore Wheel, Bar Inventory, Attendance, Payroll and Tips read views; open Table Allocation and confirm the layout and dine-in dashboard metric; confirm a manager sees the same tasks as before. At the next normal Allocation update, confirm the other tab refreshes (F-04 live refresh is still only unit-tested, hosted verification partial).
- Production performance was not re-measured (no authenticated session); Development figures stand and are not combined with the database figures.
- Safari, screen reader, physical device, CSP report-only rollout, RUM and SLOs remain deferred. Original session freeze root cause remains unverified.
- No GitHub issue titled V2.0.15 exists (single targeted search); none created or closed.

## Cleanup

Isolated rehearsal container `lineup-v2015-prod-rehearsal-20261229` removed. The encrypted backup and evidence folder are retained. The Phase 2 restore container `lineup-v2015-p2-restore-20261228` (DEV data) was not touched.

## Recovery if a regression appears

Application: roll back to `dpl_RB21eReqTroLrvs4E1udcriTmSCm` (verified compatible with schema 110). Database: schema rollback SQL (`rollback-full.sql`, rehearsed, SHA-256 prefix `52a88dc3f0fecc19`) is in section 6 of the release package; use it only with a separate owner decision. Never restore the backup over Production without a reviewed decision (it would discard newer data).

Roadmap: V2.0.16 Premium UI/UX Revamp - planning, not started. V2.0.17 planning preserved. V2.0.18 shelved.
