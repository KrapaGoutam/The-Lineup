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

| Item | Status | Detail |
|---|---|---|
| F-06 request-scoped `getUser()` | **Done, scoped** | `src/lib/supabase/verified-user.ts`: React per-request cache keyed by the cookie access token; sign-in/out/refresh change the token so a changed identity cannot hit an older answer; failures never cached; used only in `requireLiveSession`, the active-context resolver and `getCurrentUser`. Application-level only: **Auth-server request reduction not measured** (Management logs unavailable). Source-text identity guard (`entry-boundary.test.ts`) updated to require the memo still verifies via `auth.getUser()` and never trusts `session.user`. 6 unit tests. |
| Tasks actor reads | Done | `getTasksActor` resolves the entry user and the authority RPC together (both must pass). pgTAP/unit assertion about call order replaced by the real contract (mismatch still refuses). |
| F-01 module availability refresh | Done, unit level | `useBoundedRefresh` + Settings button states (pending, 15 s timeout "Try again" with alert). Hosted check with a hung refresh not run. |
| Observability | Started | `src/lib/perf-trace.ts` structured one-line phase timing (no identifiers/payloads), used by the History feed action. |
| Chore Wheel test 1 (stale manager correction) | **Fixed** | Now asserts the post-#364 contract (manager acts on an active-run cell without the override; actor and `manager_correction` recorded; earlier completion untouched). |
| Chore Wheel test 2 (race) | **Correction to Phase 1**: that test has no container dependency; it passed 5/5 full-file runs on a clean isolated stack. The hardcoded container name is in four other local suites and one script; replaced by `tests/local/support/db-container.ts` (env `LOCAL_DB_CONTAINER`, else `supabase_db_<project_id>`). |
| pgTAP 0098 | Fixed | dblink lock connection no longer hardcodes host port 54322. |

## 4. NOT done (carry forward, in priority order)

1. **Hosted DEV migration path** for section 2 (backup → isolated restore → rehearsal → owner approval → apply → re-measure History on hosted DEV; expected feed data phase to fall from ~1.1 s).
2. **History client**: collapse feed + chore-run history into one action (one preamble, parallel reads) and stop the focus refresh from queuing ahead of History; drop the `count: exact` doubling only if truncation can still be proven. Not started; the migration is the larger lever.
3. **F-04** consumer map and scoped Allocation refresh; **F-07/F-08** caps and sweep relocation (keyset History/Attendance); remaining bundle work; security/dependency verification; scalability and reliability reconciliation; production-readiness checklist reconciliation; consolidated final gate (Vitest, build, Playwright incl. WebKit, pgTAP, hosted DEV acceptance), exact-head CI, Preview, independent review, merge. None started.
4. The remaining `router.refresh()` call sites and other client awaits without deadlines (F-01 sweep) are not yet inventoried.

## 5. Local environment (this worktree)

- `supabase/config.toml` is edited **locally and uncommitted** (project_id `lineup-v2015-p2`, ports 593xx) so the isolated stack does not collide with other stacks. Never `git add` it. Stack: `npx supabase start` / `stop --no-backup` in this worktree; container `supabase_db_lineup-v2015-p2`.
- Hosted harness (untracked, in `.tmp/v2-0-15-p1/tests/hosted-p15/`): `p2-hist.spec.ts` times History server actions; `p2-ids.spec.ts` maps action ids to names. Evidence and SQL probes in `%LOCALAPPDATA%\TheLineup-DEV-Backups\V2-0-15-P2` (`hist-*.json`, `explain*.cjs`, `timing*.sql`).
- Deployments: base `the-lineup-8uuvsjzdn-onepiece11.vercel.app` (d37d69a); candidate with phase logging `the-lineup-m8sbb7yua-onepiece11.vercel.app` (904db4a).
