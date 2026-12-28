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

Method: untracked hosted harness (never committed) injects a real GoTrue session cookie for synthetic users in the `P2ACC-3a294d0a` acceptance org (the Preview's PIN pepper differs from local `.env`, so the PIN route rejects locally-created fixtures on both base and PR — an environment fact, not a regression). Expiry is simulated by forging an expired access token (refresh token intact) or deleting the user's `auth.sessions`; failures by Playwright route interception of server-action POSTs. Fixtures use `P15ACC-*` users and are deleted in `afterAll`.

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
- PIN-pepper parity between local `.env.development.local` and the Preview environment (blocks locally-created PIN fixtures from signing in on Previews).

## 6. Ledgers

DEV 109 (`20261229090000`, two indexes); PROD 108 (`20261228090000`) unchanged; `main` = `4927f69f` unchanged.
