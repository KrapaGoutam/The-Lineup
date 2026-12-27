# V2.0.14 decisions

## Taken (from the approved plan)

- Four phases, one Production release after Phase 3; no intermediate releases.
- Eight dashboard metrics, listed periods, five selected enhancements only ([PRD.md](PRD.md)).
- Automatic clock-out = recorded fallback time + separate execution deadline; disabled by default.
- Paired device ≠ management authority; employee PIN never opens management.
- Manager access is per branch, default off, owner-controlled, audited; no switching for managers.

## Owner-approved Phase 1 decisions (2026-12-19)

| ID  | Question                              | Approved decision                                                                                                                                                                  |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-1 | Management session carrier            | Opaque server-side session row + Secure, HttpOnly, SameSite=Strict cookie; canonical PIN verification with isolated Auth sign-in immediately signed out; service-only guarded RPCs |
| D-2 | Timeouts                              | 10 min idle, 60 min absolute; both server-enforced; polling never refreshes idle; explicit sign-out revokes                                                                        |
| D-3 | Which roles the manager toggle covers | Location `manager` + organization `general_manager` + Overall manager; `assistant_manager` stays denied                                                                            |
| D-4 | Management entry affordance           | Separate "Management sign-in" button on kiosk home (not the employee PIN pad)                                                                                                      |

Mapping check: today's `kiosk_can_manage_location` already admits Overall manager and org general_manager with no toggle; D-3 makes the toggle apply to them for the new workspace only, leaving device pairing management unchanged.

## Owner-approved Phase 2 decisions (2026-12-21)

| ID  | Question                | Approved decision                                                                                                                                                                                                                                          |
| --- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-1 | Design reference        | No mockup exists; follow the PRD, the TheLineup design system and the Phase 1 kiosk UI                                                                                                                                                                     |
| D-2 | Completed Hours         | Payable hours (matches reporting and payroll); actual worked hours are shown separately and shifts with unclassified breaks are flagged, not silently counted                                                                                              |
| D-3 | Payroll months          | Kiosk Add, Edit and Void are blocked when the employee's payroll period already exists; clock-out stays allowed; financial history is preserved                                                                                                            |
| D-4 | Overdue / All Clock Out | Overdue = previous service date AND open more than 16 hours. All Clock Out excludes overdue shifts (listed, with a "Set end time" action); they are corrected with Edit and an explicit end time. The server also rejects an overdue clock-out (`OVERDUE`) |

Other Phase 2 decisions: PIN limiter race fixed in this phase (`kiosk_pin_attempt_reserve`, per-organization advisory lock, reserve-then-confirm); guarded service-only functions impersonate the session actor server-side so existing attendance RPCs run unchanged and the browser never supplies identity; bulk operations are all-or-nothing with per-row stale-version protection (limits 50 add/update/void, 200 clock-out); automatic clock-out is not enabled (card reads "Not enabled yet") until Phase 3; Overall/external workspaces and a disabled Attendance module show "not available" instead of data; exports neutralize spreadsheet formula prefixes.

## Owner-approved Phase 3 decisions (2026-12-27)

| ID  | Question              | Approved decision                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-1 | Scheduler             | Supabase `pg_cron`, every 5 minutes (Vercel Hobby cannot schedule below 15 minutes). Three independent activation conditions: job registered, global switch on, workspace enabled. The migration registers nothing and enables nothing. Delay of up to about 5 minutes is normal; the configured fallback time is always what is recorded, never the run time.                                                                          |
| D-2 | Weekly schedule       | Seven weekday rows, each with a recorded fallback time and an execution deadline (default 23:59), both on the service date. Fallback must not exceed the deadline. Edits create an append-only revision that takes effect for deadlines not yet passed. Copy to chosen weekdays copies only the two times.                                                                                                                              |
| D-3 | Catch-up and old data | 36-hour catch-up window past the deadline. Shifts open before automation was first enabled are never closed. No backfill of completed attendance. Older open shifts go to the review inbox (at most 25 per run) and are never auto-closed. A manual clock-out before a delayed run wins. Disabling stops processing at once (re-checked inside the per-employee lock).                                                                  |
| D-4 | Open break            | A break open at the deadline, or taken after the recorded time, creates a review exception and changes no attendance. Break lengths are never invented.                                                                                                                                                                                                                                                                                 |
| D-5 | Payroll and review    | Frozen payroll periods are never modified automatically. An automatic close stays `auto_clocked_out` (payroll-unapproved) until a person confirms or corrects it; both are atomic and re-check the payroll freeze at that moment. Correct keeps the original automatic clock-out in the history. An exception can be acknowledged but never "confirmed".                                                                                |
| D-6 | Who can do what       | Settings, preview and dry run: owner only. Review inbox: owner and enabled managers, via the Phase 1 management session. Assistant managers and employees are denied.                                                                                                                                                                                                                                                                   |
| D-7 | Dependency security   | Separate branch, plain `npm audit fix` (no `--force`), merged to development first (PR #369, 0 vulnerabilities).                                                                                                                                                                                                                                                                                                                        |
| D-8 | Hosted fixtures       | Reuse the existing synthetic organizations; the stale-session organization is used only for negative acceptance; new synthetic users only after explicit hosted authorization; no real organization is touched.                                                                                                                                                                                                                         |
| D-9 | Excluded              | Date-specific overrides, per-employee exceptions, next-day deadlines, notifications.                                                                                                                                                                                                                                                                                                                                                    |
| SA  | System actor          | A dedicated, banned, password-less auth user and profile (`00000000-0000-4000-8000-00000000a0c0`) is the actor on automatic clock-out events (`source = system`). It holds no membership, cannot sign in, and is excluded from employee lists. The audit table's actor-authority trigger is unchanged: audit rows use a null actor with `actor = system` in the payload, while the immutable attendance event carries the system actor. |

Engine safeguards: one shared evaluator for the engine, the in-lock recheck and the preview; per-employee advisory lock (`try`, skipped when busy); per-session failure isolation with 3 attempts before a permanent `ENGINE_ERROR` exception; one item per session (unique), upserted only while `retrying`; single-flight run lock; 200-session bound per tick; runs older than 90 days pruned.

## Owner-approved Phase 4 decisions (2026-12-27)

- Approval 1 (Production migration): apply exactly the three SHA-verified migrations through the guarded Management API route, before any merge. Granted.
- Approval 2 (main merge and deployment): merge `development` `8976cebe` into `main` after the database is verified at 108, then allow the automatic Vercel deployment. Granted.
- Approval 3 (scheduler registration), Approval 4 (global switch): held until the owner completes the authenticated Production smoke.
- Approval 5 (any real workspace): not authorized.
- Recovery posture accepted: forward-fix; provider backup/PITR unverified, hosted in-place restore unproven.
