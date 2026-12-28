# V2.0.15 Phase 1 — closeout evidence (2026-12-28)

Scope: PR #374 (`feature/v2-0-15-stability-performance`) against `development`. Production and `main` untouched.

## 1. Session / workspace freeze (F-01) — what is and is not proven

| Question                                                   | Answer                                                                                                                                                                                                                                           |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Was the owner's exact freeze reproduced?                   | **No.** The exact on-screen wording and the failing request were never captured. Nothing here proves the original root cause.                                                                                                                    |
| Equivalent scenarios reproduced **and** resolved?          | **Yes, one.** Location picker with a never-answering `setActiveContextAction`: base was still on the picker with no failure message at 30 s (the in-flight lock is held by code inspection); PR ends at ~15 s with the existing failure message. |
| Indefinite waiting mitigated?                              | **Yes** at the client sites and the proxy refresh listed in HANDOFF F-01.                                                                                                                                                                        |
| Scenarios that already behaved correctly (base and PR)     | Expired-refreshable, expired-non-refreshable, auth change during init, 4 concurrent tabs (fresh and expired access token), inactivity resume, slow document (25 s), unauthorized user.                                                           |
| Refresh-token race across tabs (hypothesis S1)             | **Not reproduced**: 4 tabs with an expired access token all reached the workspace; no session revoked.                                                                                                                                           |
| Serial router queue (S2), 7-day context cookie expiry (S3) | Not reproduced / not tested hosted. Still unverified.                                                                                                                                                                                            |

A timeout, a Retry screen or a Reload button is mitigation, not proof of automatic recovery. Verdict: **mitigated, original root cause UNVERIFIED.**

Method: untracked hosted harness (never committed) injects a real GoTrue session cookie for synthetic users in the `P2ACC-3a294d0a` acceptance org. (The first closeout attributed the PIN-route rejection to a Preview pepper mismatch. **That was wrong**: see section 8 — the fixtures lacked the `passcode_credentials` row the universal PIN route requires.) Expiry is simulated by forging an expired access token (refresh token intact) or deleting the user's `auth.sessions`; failures by Playwright route interception of server-action POSTs. Fixtures use `P15ACC-*` users and are deleted in `afterAll`.

Also found and fixed during hosted measurement: the root `loading.tsx` turned the `/` server redirect into a streamed 200 plus client redirect that hydrated the app twice (36 vs 16 script requests). The boundary now lives in `src/app/r/[restaurantSlug]/loading.tsx`.

### Owner capture procedure (if the freeze recurs)

1. Do not reload. Note the exact words on screen (and a screenshot).
2. DevTools → Network (Preserve log on) → note any request with status pending/red; copy as HAR.
3. Console tab: copy errors. Application tab → Cookies: note whether `sb-…-auth-token` exists and the `lineup_*` cookies' expiry (values not needed).
4. Note the time (with time zone), the account's role, whether more than one tab was open, and how long the tab had been idle.
5. Supabase Auth logs for that minute give the refresh/`token` outcomes.

## 2. Performance (hosted DEV, Vercel Preview; Windows client, same network, warm server)

Method: alternating base (`development` 29cf2b1d deployment) and PR (`fa8a679`) in 5 rounds; per run a fresh browser context with an injected session, first sample discarded, 4 timed samples; n = 20 per side. Page: signed-in workspace load of a staff user (module config off at the synthetic location). Medians with min–max; no percentile claims.

| Metric (ms)                         | Base             | PR               |
| ----------------------------------- | ---------------- | ---------------- |
| TTFB                                | 648 (553–1093)   | 656 (548–1195)   |
| DOMContentLoaded                    | 1806 (1419–2674) | 1661 (1319–2986) |
| Ready (Sign out button visible)     | 2291 (1903–3210) | 2040 (1654–3356) |
| Script requests (breakdown run)     | 16               | 18               |
| JS bytes (uncompressed, indicative) | 1.95 MB          | 1.85 MB          |

Reading: no regression; the ~11 % lower median ready time overlaps the noise band and is **not** claimed as an improvement. Not measurable on hosted DEV: Tasks/Chore/History/Bar Inventory timings — every DEV location has module configuration off ("No operational modules are enabled"), and enabling it is a configuration change not authorised here. F-03's parallel reads are therefore verified only by the local real-JWT suites and unit tests, with **no timing claim**.

Targets: page-load shell stable — achieved (no regression). Tasks/Chore load time — **not measurable**. Bundle reduction from lazy views — **not measurable** on the entry page (the lazy views load only on their tabs).

## 3. Findings F-01 … F-09

| Id         | Disposition                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-01       | Mitigated (see section 1). New this phase: location-picker switch bounded (`use-context-switch.ts`), hosted-verified.                                                                                                                                                                                                                                                                                       |
| F-02       | Fixed (exact-count paging in three readers; 2,500-row regression test). Hosted check beyond 1,000 rows not run: it needs >1,000 synthetic attendance/financial rows, which would write append-only audit data; covered by unit test with a 1,000-row-cap double.                                                                                                                                            |
| F-03       | Done (sweeps and independent reads parallel). Local real-JWT suites pass; no hosted or timing evidence.                                                                                                                                                                                                                                                                                                     |
| F-04       | **Deferred to Phase 2 with evidence.** `loadPageData` feeds Schedule/Tips/Allocation into shared client state (Dashboard dine-in metric, tips team, header context). Per-tab loading needs a consumer map and a client-side fetch path; not safe to do blind. Allocation `router.refresh()` (11 sites) re-runs the whole load; a scoped refresh action returning only the Allocation context is the design. |
| F-05       | Partial (two manager-only views lazy).                                                                                                                                                                                                                                                                                                                                                                      |
| F-06       | **Deferred to Phase 2.** No `React.cache` exists; 151 `getUser()` call sites. Static reading: a workspace render calls it in the resolver, `getCurrentUser`, the module reader and the switcher (≥4, not measured at the Auth server — the Management logs endpoint was unavailable). Safe design: a request-scoped memo for read-only loaders only, with per-action opt-outs for sign-in/out/switch paths. |
| F-07, F-08 | Phase 2 (F-08: caps 500/400/200 unchanged by instruction; cursor design in backlog).                                                                                                                                                                                                                                                                                                                        |
| F-09       | Done: two indexes applied to hosted DEV (ledger 108 → 109). Benefit shown only on DEV-sized data with `enable_seqscan=off`; at DEV scale the planner prefers seq scans. A third index (`tasks_active_register_idx`) was dropped because the planner kept an existing index.                                                                                                                                 |

## 4. Existing Chore Wheel failures (not weakened, not skipped)

Both fail identically on the unmodified base `chore-data.ts`/`tasks-data.ts` (verified by temporarily restoring base files):

1. "a manager can correct another person's cell only after the board explicitly allows it": encodes the **pre-#364** authority rule (commit `8fed7f7` made managers/assistant managers act on any applicable active-run cell without the override). **Stale test expectation, not a product bug.** Phase 1 does not touch the `chore_cell_set` write path or its authority.
2. "any-one chores have exactly one winner under a race": the harness shells into the default container name `supabase_db_restaurant-roster`; fails on a remapped local stack. **Environmental.**

Both carry to Phase 2 (update test 1 to the #364 rule; make test 2 container-name configurable). Non-blocking.

## 5. Phase 2 backlog (additions from this phase)

- F-04 scoped Allocation refresh action and per-tab context load (needs consumer map).
- F-06 request-scoped `getUser()` memo with action opt-outs.
- Sweep for other unbounded client awaits on server actions (e.g. `clearActiveContextAction` in the context notice, module "Refresh availability") — the hosted "Refresh module availability" click showed no visible outcome under a hung action.
- Tasks sweep relocation (pg_cron) and the cap/cursor redesign (History and Attendance keyset pagination; Tasks caps stay 500/400/200 until then).
- F-07 set-based notifications sweep; F-10…F-16 as planned.
- Update/repair Chore Wheel tests above; make the local-suite harnesses read the container name from the stack.
- Hosted acceptance of Tasks/Chore/Bar Inventory/pagination needs an owner-approved synthetic module configuration at a DEV location.
- Safari/WebKit and screen-reader passes.

## 6. Ledgers

DEV 109 (`20261229090000`, two indexes); PROD 108 (`20261228090000`) unchanged; `main` = `4927f69f` unchanged.

## 7. Owner conditional acceptance (2026-12-28)

The owner accepted the Phase 1 CONDITIONAL PASS and the residual uncertainty: **the original intermittent freeze was not reproduced and its root cause remains unverified.** What is established: indefinite waits are bounded; an equivalent hosted failure (hung location-picker action) was reproduced and resolved; the hosted session/workspace recovery scenarios behave correctly. The capture procedure in section 1 stays in force. The acceptance does not cover newly discovered regressions or security defects (none found in this closeout).

## 8. PIN sign-in on Preview — corrected

Root cause of the earlier rejection: `universalPinLogin` requires an **active `passcode_credentials` row** (profile, organization, locator `hmac(pepper, "<orgId>:<pin>")`) plus an active membership in that organization; fixtures that only had `personal_pin_accounts` were denied. Adding that row (the same row enrollment writes) makes real PIN sign-in succeed on the PR Preview (`POST /api/auth/passcode` 200, workspace shown in 5.3 s). **No Vercel variable was read, changed or rotated; the pepper was never mismatched.** PIN sign-in: VERIFIED on the PR Preview for the retained fixture user.

## 9. Synthetic DEV module configuration (retained)

- Organization `P2ACC-3a294d0a Synthetic Acceptance (do not use)` (id in the backup-folder `mod-fixture.json`), location **Main branch** `dc155278-f393-49d3-940a-0964746fc776`. Real restaurant organizations untouched.
- Before: no module configuration rows. After (enabled through the supported owner UI, Settings → Locations → Manage → Modules): `tasks` and `bar_inventory` enabled. Enforcement mode stays `staged`. No other module (no attendance, payroll, tips, schedule) and no automatic clock-out.
- Fixtures: users `ModOwner`, `ModManager`, `ModStaff` (Main branch) and `ModSecondMgr` (Second branch), all tagged `P15MOD`, emails `p15mod-*@harness.invalid`; `ModManager` also has the `passcode_credentials` row. Data: 63 tasks `P15MOD done NNN` (60 completed) / `P15MOD open N` (3) inserted with the service role into the synthetic org, and one chore board `P15MOD Daily Prep` (2 columns, 3 chores) built through the Manage UI.
- Disposition: **retained** for Phase 2 hosted acceptance; no real employee, attendance, payroll or financial record touched; no notifications sent. Removal: delete the `P15MOD` users/tasks/board and the two config rows.

## 10. Hosted module acceptance (candidate `otwf83989` = `fa8a679` code; PR head `92a7a09` differs only in a comment) and timings

All PASS: Tasks (3 open tasks visible to the manager; staff has no Manage/Bar Inventory); History (header "63 tasks", 60 completed + 3 open rendered, no duplicates, DB count 60; the date-ordering/kind filters were not exercised beyond the default view); Chore Wheel (board, 3 chores, 2 columns visible to manager; staff can open it; completion writes were not exercised hosted); Bar Inventory (owner only; Dashboard/Inventory/Order Drafts/Manage sub-tabs render; the catalog is empty so there is no functional data check; **no additional scripts loaded when opening the sub-tabs** — the lazy views' chunks were not observed separately because the lazy import sits behind actions not exercised); isolation (Second-branch manager sees none of the Main branch data and no Tasks tab). Hosted verification stops at 63 rows: **nothing beyond 1,000 rows was run hosted** (the 2,500-row case remains a unit test).

Timings, hosted DEV, alternating base (`development` deployment) and candidate, n = 16 base / 13 candidate (one candidate run stopped after one sample), medians in ms:

| Measure                             | Base  | Candidate |
| ----------------------------------- | ----- | --------- |
| Tasks initial (SSR content visible) | 1,858 | 1,780     |
| History open to full list           | 5,589 | 5,601     |
| Chore Wheel tab (client switch)     | 66    | 71        |
| Bar Inventory tab open              | 1,122 | 1,188     |
| Initial requests                    | 19    | 22        |

**No measurable difference**; the three extra requests are the new error/loading chunks. F-03's parallel sweeps show no observable gain at this tiny dataset; no improvement is claimed. Finding for Phase 2: History takes ~5.6 s for 63 rows on both builds. Indexes: benefit unproven under natural plans (Phase 2).

## 11. Revised roadmap and carry-forward

V2.0.15 Performance, Stability and Production Readiness; V2.0.16 Application-wide Premium UI/UX Revamp; V2.0.17 Tasks Lifecycle and UX Enhancements (the former V2.0.16 Tasks planning, audits and mockups move here); V2.0.18 Reporting Center — shelved. F-04, F-06, F-07/F-08, the two Chore Wheel tests, unbounded server-action waits, module-availability refresh recovery, remaining bundle work, hardening, scalability, observability, Safari/WebKit and screen-reader passes, and natural-plan index verification carry into Phase 2. The History 5.6 s load is added.
