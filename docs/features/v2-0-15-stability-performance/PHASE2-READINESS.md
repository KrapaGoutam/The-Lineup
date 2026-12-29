# V2.0.15 Phase 2 — Production readiness reconciliation, caching assessment, findings

Status: written 2026-12-29 on PR #375. Evidence references are to PHASE2-PROGRESS.md sections and to
the encrypted/untracked evidence folder `%LOCALAPPDATA%\TheLineup-DEV-Backups\V2-0-15-P2-20261228\`.
Classification vocabulary: IMPLEMENTED, VERIFIED EXISTING, MANAGED BY PLATFORM, PARTIAL, NOT APPLICABLE,
DEFERRED (with reason), BLOCKED. Nothing here is silently "done": every PARTIAL / DEFERRED row names
what is missing.

## 1. Applied migration (hosted DEV only)

`20261230090000_v2_0_15_tasks_rls_single_level_eval.sql`, SHA-256
`da5ac2a15bf283222fdbb850ddabb4ac523e5da37366d715824ce9729a643200`, applied to DEV
`opmujepkemwcdxxorhfd` with the CLI route (`db push --linked`, isolated workdir, dry run first, exactly
one pending migration). DEV ledger 109 -> 110 (recorded once); PROD `ftadewtkjlaotfdvtjcv` stays 108.
Post-apply catalog: helpers SECURITY DEFINER, `search_path=""`, STABLE, owner postgres, ACL
`postgres + authenticated` only (anon none), `tasks_is_assignee` still not executable by
authenticated, policies `tasks_select` (permissive) + `tasks_module_enforcement` (restrictive) intact,
only `schema_migrations` changed among table contents; function / policy / function-ACL catalogs
changed only by the migration's own objects.

Real-session hosted probe (read-only, `hosted-probe-post.json`, `hosted-probe2-post.txt`):

- 66 DEV users with a live session x 150 tasks = 9,900 pairs: the old per-row formula and the real
  `tasks_select` policy return identical id sets for every user (0 mismatches; 8 users see tasks,
  3 are managers).
- Fixture identities through real GoTrue + PostgREST: ModManager 63 at home / 0 at the second
  location; ModStaff 63 / 0; ModSecondMgr 0 / 0 (no access to the home location); anonymous: 401 / 42501. The new helpers are not reachable over REST (PGRST202).
- Direct helper call as `authenticated` returns only the caller's own levels (ModManager 3 at home,
  0 at the second location; ModSecondMgr the reverse; ModStaff 1 at home).
- Not exercised on hosted DEV: module-disabled enforcement (enforcement is staged on DEV and was not
  switched), multi-organization users (no such DEV fixture). Both are covered by pgTAP 0100 (52 assertions).

Pre-apply gap closure added to pgTAP 0100 (21 -> 52): inactive / archived location, expired and
foreign session, overall manager / assistant manager without membership, helper ACLs and direct
invocation, completed / cancelled states, revoked membership, module enforcement (restrictive AND), and the
single-location compatibility fallback. Recurring-occurrence rows were not added (the policy reads no
recurrence column; tasks_recurrence_pair makes fixtures awkward) - stated limit.

The reviewer's optional P3 hardening (live-session check inside `tasks_caller_assigned`) was measured:
staff reads 58 ms -> 390 ms at 3,075 rows. It is defence in depth only: the policy path is already gated
by `tasks_caller_levels()` (live session) and the helper answers only about the caller's own assignment.
Rejected, documented, not a security correction.

## 2. History performance (what is measured, and what is not)

| Layer                                                                                   | Evidence                           | Result                                              |
| --------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------- |
| RLS cost (hosted DEV, real session, EXPLAIN ANALYZE, 5 runs)                            | before 280-333 ms (count / feed)   | after ~30 ms for manager and staff, count and feed  |
| RLS cost, restored DEV data, local container, 3,075 rows                                | 3.9-5.3 s manager, 4.5-5.0 s staff | 56-78 ms / 74-98 ms                                 |
| Bundled History server action, hosted                                                   | 1.4-1.9 s                          | 0.75-1.09 s after the migration (same Preview code) |
| End to end, same code (bundle), same older marker, n=8 -> n=9                           | median 4.5 s, min 1.78 s           | median 2.57 s, min 0.92 s                           |
| Client consolidation, post-migration, new marker (first History row painted), n=10 each | base code median 1,554 ms          | bundle code median 1,059 ms                         |

Attribution (these are the only like-for-like comparisons available; hosted pre-migration runs with the
newer marker cannot be reproduced without rolling the migration back, which was not authorised):

- RLS migration: server action 1.4-1.9 s -> 0.75-1.09 s; end-to-end median 4.5 s -> 2.6 s (older marker).
- History client consolidation (one action instead of two): median 1.55 s -> 1.06 s with the migration applied.
- Snapshot-queue optimisation: ATTEMPTED and REVERTED. Folding the Chore Wheel snapshot into the History
  bundle made History rows appear later (median 2.29 s) because the snapshot then gated first paint.
  The open-time `getTasksSnapshotAction` / `getChoreSnapshotAction` stay separate actions; the long
  tail (3-4 s in ~3 of 10 opens) is those actions queued ahead of History by the Next.js client.
- Combined: no single comparable before/after number is claimed. The 1.1 s server-phase estimate from
  Phase 2 checkpoint 1 was NOT realised exactly: the data read fell from ~1.1 s to ~0.03 s, the rest of the
  action is the shared preamble (session, caller, guard).

## 3. Findings disposition

- F-01 unbounded waits: Refresh module availability is bounded (15 s) with a retryable failure state and
  is now VERIFIED on hosted DEV (Preview agcdtvot6, ModSecondMgr): a hung RSC refresh shows
  "Checking availability..." then the failure alert at 15.3 s, and Try again recovers.
  Mutating server actions are intentionally NOT given client timeouts: a client wait expiring does not
  cancel the server mutation, and an unknown outcome must not invite a duplicate write; the existing
  pending/disabled controls (`pendingIds`, `pendingCells`, serial action queue) prevent double submission.
  Remaining read-only waits were reviewed by pattern, not exhaustively timed - PARTIAL.
- F-04: consumer map. `loadPageData` (src/lib/page-data.ts) is the single loader behind every
  `router.refresh()`: it re-resolves the context, user, module config and context list and re-reads the
  Schedule, Tips and Allocation contexts. `allocationContext` has exactly one consumer
  (AllocationWorkspace); Schedule and Tips contexts feed operations-app state; the Dashboard dine-in
  numbers come from `getDashboardAction`, not from the page loader. IMPLEMENTED: Realtime
  invalidation and refocus/online revalidation in the Allocation workspace now call the existing
  authorised `getAllocationContextForDateAction` for today only and fall back to the full refresh on
  any failure, stale workspace, or day rollover (3 unit tests). NOT changed (deliberately): the
  mutation paths, which still revalidate through `revalidatePath` and `router.refresh()`, the
  stale/conflict fallbacks, and the page loader itself. Request-count reduction was reasoned from code
  and unit-tested; it was NOT measured on hosted DEV.
- F-06: request-scoped `getVerifiedUser`: IMPLEMENTED (Phase 2 checkpoint 1) plus a defect fix this
  round: a malformed Auth answer no longer produces an unhandled rejection (it failed CI Vitest with
  "Cannot read properties of undefined"); not memoised on failure; keyed by access token per request;
  never persisted. Auth-server request reduction is NOT measured.
- F-07: the active-task snapshot capped at 500 hid tasks silently. IMPLEMENTED: it now requests 501,
  slices, and exposes `tasksTruncated`; the Tasks workspace shows a status notice (2 tests). History feeds
  were fixed in Phase 1 (exact-count paging with `truncated`). Events (400) and checklist items (2,000) are
  audit/detail bounds: not changed, still bounded, PARTIAL.
- F-08: sweeps on the read path. MEASURED on restored DEV data: the five sweeps cost 19 / 4 / 6 / 3 / 4 ms
  cold and about 1.5 ms each when idempotent; they already run in parallel (Phase 1). No scheduler is
  needed for latency and none was added. Keyset pagination: DEFERRED - result sets are bounded and
  flagged, 2,500-row paging regression coverage is kept, and no current volume needs it.

## 4. Caching / Redis assessment

Decision: NO Redis and no new caching layer. Reasons, from evidence:

- The dominant repeated cost (RLS authority evaluation, ~1.1 s per History read) is gone at the source
  (~30 ms). What remains is the shared server preamble (~0.4-0.5 s) and Next.js action serialisation.
- Data that must never be cached across requests: authorisation, Attendance, Payroll, Tips, live
  Allocation state. Everything left on the hot path is one of those or per-user.
- Existing platform capacity is enough: Vercel's CDN already serves static assets with compression;
  Supabase connection pooling is managed; Server Actions are stateless.
- Request-level dedupe exists (React `cache` memo for `getUser`, F-06). No `unstable_cache` / `use cache`
  is used and none is justified by measurement.
- A shared cache would need tenant+location keyed invalidation on every write path; the cost and risk
  outweigh a benefit that no measurement shows.
- Reconsider if: a post-launch trace shows a repeated read-only query > 200 ms that is identical across
  users (e.g. module configuration or the context list) - then a short-TTL, tenant-keyed cache of those
  rows only, using free-tier Vercel/Next primitives first.

Other performance items: dynamic imports are used for Bar Inventory views (2 sites); the app uses no
`next/image`, so image formats/lazy loading are NOT APPLICABLE until images appear; there is no search
box needing debounce on the audited paths (no debounce code; not exhaustively audited); Brotli/gzip and
CDN caching are MANAGED BY PLATFORM (Vercel); Core Web Vitals were NOT measured - DEFERRED to a
production-traffic RUM decision (needs `@vercel/speed-insights` or similar; not added to avoid a new
dependency without approval).

## 5. Security and dependencies

- `npm audit`: 0 vulnerabilities (all and production-only) on the lockfile used by CI; CI log also
  shows 0. Installed Next 16.4.6 = package.json = what the Preview builds.
- Added baseline browser security headers (nosniff, X-Frame-Options DENY, Referrer-Policy,
  Permissions-Policy) in `next.config.ts`, with a unit test; cannot affect behaviour (no iframe /
  camera / geolocation / window.open use found by grep).
- NOT added (DEFERRED): Content-Security-Policy. Next.js needs per-request nonces for inline bootstrap
  scripts; recommended path is report-only first, then enforce. Needs an owner/engineering decision.
- Verified existing: RLS exercised across the 103 pgTAP files, RBAC via definer helpers,
  server-side zod validation on actions, rate limiting on auth/passcode routes and kiosk PIN paths,
  server-only secrets, httpOnly Supabase cookies via `@supabase/ssr`, audit tables append-only.
  Not re-audited line by line in this round (earlier phases' reviews stand): CSRF relies on Next Server
  Actions' built-in origin check; SQL injection surface is PostgREST/RPC parameters only.

## 6. Scalability, reliability, observability, maintainability

- Scalability: MANAGED BY PLATFORM (Vercel serverless autoscaling; Supabase pooler); app is stateless;
  the per-statement RLS cost is now constant in rows (hosted ~30 ms floor, scales with number of
  locations in the candidate set, 44 on DEV). Load testing against hosted infrastructure: NOT done.
- Reliability: idempotent sweeps (existing), pgTAP concurrency tests, bounded refresh (F-01),
  independent per-half failure in the History bundle, fall-back to full refresh on every scoped-refresh
  failure. Backup and restore are proven (encrypted DEV backup restored and rehearsed this round);
  production PITR/backup configuration: not verified (platform).
- Observability: structured JSON timing trace for the History feed and History bundle (no
  identifiers, payloads or secrets). Request correlation, alerting and SLO targets: DEFERRED -
  recommended: a p95 History read < 1.5 s and error rate dashboards in Vercel observability, no new
  vendor. OpenTelemetry: not added (no measured need).
- Maintainability: shared local DB container resolver, backup tooling now requires an explicit
  expected ledger, F-06 guard test, new tests listed in PHASE2-PROGRESS.md. Corrected diagnosis kept:
  the Chore Wheel race test never had a hardcoded container dependency.

## 7. Open items needing owner decisions

1. CSP rollout (report-only first).
2. Core Web Vitals / RUM tooling (adds a dependency).
3. Whether to authorise a hosted measurement of module-disabled enforcement on DEV (needs flipping
   enforcement, which was not authorised).
4. Release of any of this to Production remains excluded; no PROD migration was prepared or applied.
