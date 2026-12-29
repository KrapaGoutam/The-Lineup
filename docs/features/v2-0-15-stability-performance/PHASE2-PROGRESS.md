# V2.0.15 Phase 2 — progress record (2026-12-28)

Branch `feature/v2-0-15-production-hardening` (worktree `.tmp/v2-0-15-p2`), base development `d37d69a5`, draft PR #375 into `development`. Production and `main` untouched (main `4927f69f`, PROD ledger 108). DEV ledger 109. **Phase 2 is NOT complete**: this file records what is done with evidence, what is not, and the exact next step.

## 1. History bottleneck — root cause found (evidence, not assumption)

Hosted DEV, development deployment `d37d69a`, synthetic org `P2ACC-3a294d0a`, 63 tasks, manager fixture.

1. **Client**: opening History fires 3 to 4 server actions (`getTaskHistoryFeedAction`, `getChoreHistoryAction`, `getChoreSnapshotAction`, sometimes a focus-triggered `getTasksSnapshotAction`). Next runs a client's server actions one at a time, so they queue. Each took 0.5–2.1 s. Total 1.7 s (clear queue) to 7.5 s (queue polluted by a refresh). n=12 per side: base median 5,360 ms, min 1,669, max 6,175.
2. **Server (structured phase log, Vercel runtime logs)** for the feed action, ~1.5 s total: session 40 ms, actor 290–390 ms, module guard 35 ms, **data read ~1,150 ms (75 %)**.
3. **Database (EXPLAIN ANALYZE as the authenticated manager, read-only, DEV)**: the feed's tasks query takes **0.8 ms without RLS and ~333 ms with RLS** for 60 rows; PostgREST's `count: exact` probe repeats it (~280 ms). The policy `tasks_select = private.tasks_can_view(id)` runs the live-session join (~0.5 ms, row independent) and the level calculation (~0.45 ms) several times **per row**. Cost is linear in rows (~5 ms/row on DEV). It is not pagination, indexes (Phase 1 added them) or payload.
4. Preamble micro-optimisations (F-06 memo, actor parallelism) were measured on a Preview: n=12 per side, totals overlap (candidate median 3,620 vs 5,360 ms, ranges 1,615–6,051 vs 1,669–6,175). **No improvement is claimed from them**: the noise band is the queue state, not the preamble.

## 2. Fix prepared — NOT applied to hosted DEV

Migration `supabase/migrations/20261230090000_v2_0_15_tasks_rls_single_level_eval.sql`, SHA-256 `da5ac2a15bf283222fdbb850ddabb4ac523e5da37366d715824ce9729a643200`, finding: History bottleneck (F-08/F-09 follow-up).

- Adds `private.tasks_caller_levels()` (definer, stable): the caller's Tasks level per candidate location, computed once per statement. `tasks_select` now tests membership in that hashed set (manager level ≥ 2 sees all; level ≥ 1 sees non-`task` kinds, all-team/anyone tasks and own assignments).
- Adds `private.tasks_caller_assigned(uuid)` (definer; caller's own assignment only). `private.tasks_is_assignee` keeps its ACL, as pgTAP 0026 requires.
- `tasks_is_manager` / `tasks_can_view` compute the level once instead of 2–3 times (task_events, assignments, checklist items and write RPCs still use them).
- No table, index, data, grant on existing helpers or write path changes. Forward-only. Rollback: restore `tasks_select` to `private.tasks_can_view(id)` and the two old bodies (kept as the oracle in pgTAP 0100), then drop the two new functions.
- Evidence (local stack, 1,000 tasks, manager, real RLS as `authenticated`): **3,127 ms to 64 ms (≈49×)**; same visible rows. pgTAP `0100` (21 assertions) compares every decision with a verbatim copy of the old functions across 11 users × 6 tasks, and the policy's visible set per user; a mutation (policy threshold ≥1) is caught. Full pgTAP 103 files pass; local real-JWT task and chore suites 49/49.
- **Needs before hosted apply** (owner rule): fresh encrypted DEV backup, isolated restore, rehearsal of this exact migration (DEV 109 → 110), then explicit owner authorization. Phase 1 tooling is in `%LOCALAPPDATA%\TheLineup-DEV-Backups\V2-0-15-P1-20261228` (scripts hardcode ledger 108, adapt to 109).
- **Security review point**: the new `tasks_select` runs as the invoker and depends on two definer helpers granted to `authenticated`. Reviewer should confirm (a) the candidate filter cannot hide a location the old path showed (`tasks_profile_level` > 0 only via an Overall role or an active membership in the location's organization), (b) `tasks_caller_assigned` discloses only the caller's own assignment.

## 3. Other work done (commits on the branch)

| Item                                          | Status                                                                                                                                                                                                                                                                                                              | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-06 request-scoped `getUser()`               | **Done, scoped**                                                                                                                                                                                                                                                                                                    | `src/lib/supabase/verified-user.ts`: React per-request cache keyed by the cookie access token; sign-in/out/refresh change the token so a changed identity cannot hit an older answer; failures never cached; used only in `requireLiveSession`, the active-context resolver and `getCurrentUser`. Application-level only: **Auth-server request reduction not measured** (Management logs unavailable). Source-text identity guard (`entry-boundary.test.ts`) updated to require the memo still verifies via `auth.getUser()` and never trusts `session.user`. 6 unit tests. |
| Tasks actor reads                             | Done                                                                                                                                                                                                                                                                                                                | `getTasksActor` resolves the entry user and the authority RPC together (both must pass). pgTAP/unit assertion about call order replaced by the real contract (mismatch still refuses).                                                                                                                                                                                                                                                                                                                                                                                       |
| F-01 module availability refresh              | Done, unit level                                                                                                                                                                                                                                                                                                    | `useBoundedRefresh` + Settings button states (pending, 15 s timeout "Try again" with alert). Hosted check with a hung refresh not run.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Observability                                 | Started                                                                                                                                                                                                                                                                                                             | `src/lib/perf-trace.ts` structured one-line phase timing (no identifiers/payloads), used by the History feed action.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Chore Wheel test 1 (stale manager correction) | **Fixed**                                                                                                                                                                                                                                                                                                           | Now asserts the post-#364 contract (manager acts on an active-run cell without the override; actor and `manager_correction` recorded; earlier completion untouched).                                                                                                                                                                                                                                                                                                                                                                                                         |
| Chore Wheel test 2 (race)                     | **Correction to Phase 1**: that test has no container dependency; it passed 5/5 full-file runs on a clean isolated stack. The hardcoded container name is in four other local suites and one script; replaced by `tests/local/support/db-container.ts` (env `LOCAL_DB_CONTAINER`, else `supabase_db_<project_id>`). |
| pgTAP 0098                                    | Fixed                                                                                                                                                                                                                                                                                                               | dblink lock connection no longer hardcodes host port 54322.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## 4. NOT done (carry forward, in priority order)

1. **Hosted DEV migration path** for section 2 (backup → isolated restore → rehearsal → owner approval → apply → re-measure History on hosted DEV; expected feed data phase to fall from ~1.1 s).
2. **History client**: collapse feed + chore-run history into one action (one preamble, parallel reads) and stop the focus refresh from queuing ahead of History; drop the `count: exact` doubling only if truncation can still be proven. Not started; the migration is the larger lever.
3. **F-04** consumer map and scoped Allocation refresh; **F-07/F-08** caps and sweep relocation (keyset History/Attendance); remaining bundle work; security/dependency verification; scalability and reliability reconciliation; production-readiness checklist reconciliation; consolidated final gate (Vitest, build, Playwright incl. WebKit, pgTAP, hosted DEV acceptance), exact-head CI, Preview, independent review, merge. None started.
4. The remaining `router.refresh()` call sites and other client awaits without deadlines (F-01 sweep) are not yet inventoried.

## 5. Local environment (this worktree)

- `supabase/config.toml` is edited **locally and uncommitted** (project_id `lineup-v2015-p2`, ports 593xx) so the isolated stack does not collide with other stacks. Never `git add` it. Stack: `npx supabase start` / `stop --no-backup` in this worktree; container `supabase_db_lineup-v2015-p2`.
- Hosted harness (untracked, in `.tmp/v2-0-15-p1/tests/hosted-p15/`): `p2-hist.spec.ts` times History server actions; `p2-ids.spec.ts` maps action ids to names. Evidence and SQL probes in `%LOCALAPPDATA%\TheLineup-DEV-Backups\V2-0-15-P2` (`hist-*.json`, `explain*.cjs`, `timing*.sql`).
- Deployments: base `the-lineup-8uuvsjzdn-onepiece11.vercel.app` (d37d69a); candidate with phase logging `the-lineup-m8sbb7yua-onepiece11.vercel.app` (904db4a).

## 6. Checkpoint 2 — independent RLS review, DEV backup, isolated rehearsal (2026-12-29 UTC)

Candidate migration (UNCHANGED after review): `20261230090000_v2_0_15_tasks_rls_single_level_eval.sql`
SHA-256 `da5ac2a15bf283222fdbb850ddabb4ac523e5da37366d715824ce9729a643200`. Hosted DEV ledger 109
(latest 20261229090000), PROD 108, both re-read read-only. **NOT applied to hosted DEV.**

- **Independent review (read-only subagent): PASS, no P0/P1.** Every route to level > 0 in
  `tasks_profile_level` (overall role, or active membership in the location's organization) is
  covered by the candidate-location filter; inactive/archived locations are hidden by both the old
  and new path. Helpers: SECURITY DEFINER, `search_path=''`, STABLE, revoked from public/anon,
  identity only from `auth.uid()`; `tasks_is_assignee` ACL untouched (pgTAP 0026 holds).
  Only permissive policy is `tasks_select`; the RESTRICTIVE `tasks_module_enforcement` is unchanged.
  Optional P3 (live-session check inside `tasks_caller_assigned`) was **measured and rejected**:
  it makes staff reads ~7x slower (390 ms vs 58 ms at 3,075 rows) and the policy path is already
  gated by `tasks_caller_levels()`. Direct invocation reveals only the caller's own data.
- **pgTAP 0100 extended 21 -> 41** (inactive/archived location, expired session, foreign session
  id, overall manager / assistant manager without membership, helper ACLs, direct invocation).
  Full local suite: 103 files PASS (4,662 assertions) after a fresh `db reset`.
  Not covered by 0100 (stated limits): single-location compatibility fallback, recurring/completed
  task states, module-disabled interaction (the policy does not read status; restrictive policy
  is untouched and covered by existing module-enforcement suites).
- **Backup tooling** (`%LOCALAPPDATA%\TheLineup-DEV-Backups\V2-0-15-P2-20261228\`): Phase 1 scripts
  copied; hardcoded 108 / 20261228090000 replaced by REQUIRED env vars `LINEUP_EXPECTED_LEDGER` /
  `LINEUP_EXPECTED_LATEST` (scripts throw if unset; project-ref guard, DPAPI encryption, checksum
  and manifest verification, isolation guard all kept). Baseline `source-before.json` captured
  read-only (109 / 20261229090000, 151 table digests).
- **Fresh encrypted DEV backup:** `dev-20261229T002708Z.zip.dpapi`, 764,486 bytes, encrypted SHA-256
  `72a4005956d93502631d92605f9b62e92551c3a67182a9a36a67b78b5f6db90e`; six components verified.
  `verify.ps1` PASS (149 tables). Limits: Storage object bytes, platform settings/secrets and
  custom role passwords are not in a logical dump.
- **Isolated restore** (container `lineup-v2015-p2-restore-20261228`, network none, tmpfs, no ports):
  `validate.ps1` DATA_PARITY_PASS, 149 tables row-digest equal, FK anti-joins pass; function /
  policy / function-ACL / RLS catalogs equal DEV. `relation_acls` differs exactly as in Phase 1
  (owner mapping in the restore), identical in both rehearsals.
- **Rehearsal 109 -> 110** (clone DB `p2_post` from `p2_pre`): applied the exact file by SHA;
  ledger 110 / 20261230090000; the only table content change is `schema_migrations`; helper owners
  `postgres`; ACLs as designed.
- **Authorization equivalence on restored real DEV data:** 133 users x 150 tasks = 19,950 pairs,
  synthetic live session per user: `tasks_can_view`, `tasks_is_manager` and the real `tasks_select`
  policy as `authenticated` vs the old oracle: **0 mismatches** each (1,267 visible pairs, 24 users
  with visibility, 11 managers).
- **Rollback rehearsal:** restoring the old function bodies/policy (from `pg_get_functiondef` of the
  pre-migration DB) and dropping the two helpers yields per-function and per-policy hashes identical
  to the pre-migration database (transaction rolled back afterwards).
- **Database timing under real RLS** (restored DEV data, tasks copied into one location inside a
  rolled-back transaction, `EXPLAIN ANALYZE`, natural plans, 3 runs each):

  | Rows at location | Role / query             | Before     | After    |
  | ---------------- | ------------------------ | ---------- | -------- |
  | 175              | manager count(\*)        | 293-447 ms | 7-9 ms   |
  | 175              | manager feed (limit 201) | 335-425 ms | 6-9 ms   |
  | 175              | staff count(\*)          | 335-381 ms | 6-8 ms   |
  | 3,075            | manager count(\*)        | 3.9-5.3 s  | 56-78 ms |
  | 3,075            | staff count(\*)          | 4.5-5.0 s  | 74-98 ms |

  Local single-container figures, not hosted History page times.

- Evidence files (not in repo): backup dir `equiv.sql`, `bench.sql`, `rb.sql`, `catalog` outputs.
- **Hosted apply command (NOT executed):** DEV migration path of record is the Management API /
  CLI push used in Phase 1 (see `apply/` in the P1 backup folder). Post-apply checks: ledger 110,
  helper ACLs, 0100-equivalent probes as a real session, History timing re-measure.

## 7. Checkpoint 2 — History client consolidation, status of remaining items

- **History client (commit 4781700):** new server action `getHistoryBundleAction` (in
  `chore-actions.ts`) runs the session / caller / workspace / module checks once and reads the task
  feed and finished chore runs in parallel; each half succeeds or fails alone. `use-tasks-controller`
  exposes `loadHistoryBundle` (absent in demo mode); `history-view` uses it when present and keeps
  the two old loaders for demo. The first arrival of the chore snapshot no longer triggers a second
  read. Tests: 341 task Vitest pass (two new component tests). Not covered: a server-action unit
  test of the bundle with real chore data (the authorization path is the same `readerFor` +
  `guardModule` + RLS-scoped reads as the two actions it replaces).
- **Hosted DEV measurement of the bundle** (Preview 6k26c7px1, manager fixture, n=9 opens, `hist-bundle.json`
  in the P2 backup dir): when the bundle runs first, History is ready in **1.78-1.93 s** with
  **one** History action (~1.4-1.9 s, still dominated by the RLS data read). In 4 of 9 opens a
  queued snapshot action (~0.75-1.0 s) and an in-flight earlier action (~1.4-1.7 s) ran before it
  and the total was 4.5-6.0 s. Median 4.5 s: **no median improvement is claimed**; the queue state
  (focus / snapshot actions the client fires on open) still decides the tail. Remaining client
  work: stop the open-time snapshot refreshes from queueing ahead of History reads.
- **Expected effect of migration 20261230090000:** removes ~1.1 s of the ~1.4-1.9 s bundle
  (server phase measured on DEV) — to be measured after approval, not claimed.
- **Not done in this checkpoint:** F-04 (consumer map: 10 `router.refresh()` sites in
  `allocation-workspace.tsx` inventoried, no safe scoped-refresh design yet), F-07/F-08 (caps,
  keyset pagination, sweep relocation), remaining unbounded client waits, dependency/security
  pass, scalability/caching assessment, readiness-checklist reconciliation, consolidated final gate.
- **CI note:** the previous head failed only `format:check` on this progress document (fixed with
  Prettier; always run `npx prettier --write` on docs before pushing).

## 8. Checkpoint 3 (2026-12-29) — migration applied to hosted DEV, verification, remaining work

- **Applied:** `20261230090000_v2_0_15_tasks_rls_single_level_eval.sql` (SHA-256
  `da5ac2a15bf283222fdbb850ddabb4ac523e5da37366d715824ce9729a643200`) to DEV only, via
  `supabase db push --linked` from `...\V2-0-15-P2-20261228\apply` after a dry run listing exactly this
  one migration. DEV 109 -> 110 (recorded once); PROD still 108; main and development unchanged.
  The backup `dev-20261229T002708Z.zip.dpapi` stayed valid (only auth session rows changed between
  backup and apply). Log: `apply-push.log`.
- Everything about verification, measurements and finding dispositions is in **PHASE2-READINESS.md**.
- Commits this round: verified-user unhandled-rejection fix; pgTAP 0100 21 -> 52; F-04 scoped live
  refresh; F-07 truncation notice; History bundle trace; security headers; the chore-snapshot-in-bundle
  experiment and its revert (45e0e70).
- Hosted harness additions (untracked, `.tmp/v2-0-15-p1/`): `hosted-probe.mjs`, `probe2.mjs`,
  `probe3.mjs`, `tests/hosted-p15/p2-hung.spec.ts`; `p2-hist.spec.ts` marker changed to "first
  `history-task-row` painted and no 'Loading history'" (the earlier '63 tasks' marker could match other
  views).
- Run-recipe traps learned: JS `String.replace` collapses `$$` (restore `do $$` blocks after generated
  edits); archived locations need `active=false` (CHECK); the Management API throttles (HTTP 429) around
  one call per ~450 ms; Vercel Hobby runtime logs keep 1 hour only; `Refresh module availability`
  renders only for a location with no enabled module (use the fixture's second location).

## 9. Consolidated final gate (2026-12-29, candidate 55d08b3)

- Local: `npm run check` (prettier, eslint, typecheck) pass; Vitest 373 files / 4,984 passed, 7 skipped; cold `CI=1 npm run build` pass; `db reset` + full pgTAP 103 files / 4,673 assertions PASS.
- CI on exact head: application, migrations-and-policies, browser-smoke (default Playwright config) all green; Vercel Preview green. Local Playwright suites beyond the CI smoke (per-module `playwright.*-local` configs, WebKit/Firefox matrix, kiosk) were NOT re-run in this phase; no screen-reader or physical-device testing was performed.
- Hosted DEV acceptance on the matching Preview (real GoTrue sessions): recovery spec 9/9 PASS (single / multi-location / multi-org load and selection, expired refreshable and non-refreshable sessions, auth change during init, 4-tab concurrent init incl. expired access, inactivity resume, slow document, hung/failed server action, picker action hang/abort). Two stale harness expectations were corrected (not product changes): the classifier looked for a visible "Sign out" that now lives in a menu, and the modules spec expected "0 chore runs" while DEV now holds 1 (created by earlier hosted checks). Modules spec: task counts 63 / completed 60 / no duplicates / DB equals fixture / cross-location isolation all PASS.
- Security headers verified live on the Preview (nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy).
- Independent diff review of the security-sensitive changes (History bundle action, verified-user memo, F-04 scoped refresh, F-07): no findings; the bundle reuses `readerFor` + `guardModule` + the same RLS-scoped reads and is read-only.
