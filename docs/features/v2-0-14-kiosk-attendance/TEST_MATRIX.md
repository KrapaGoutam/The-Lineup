# V2.0.14 Phase 1 test matrix

Local results are recorded separately from approval-dependent hosted acceptance.

| #   | Area      | Case                                                                    | Layers                   | Result                                                                                                     |
| --- | --------- | ----------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| 1   | Auth      | Employee PIN login and clock/break/report unchanged                     | existing unit + e2e      | Local PASS: full Vitest; real employee clock-in/out on desktop/tablet/mobile                               |
| 2   | Auth      | Owner establishes a management session                                  | unit, real-identity, e2e | Local PASS                                                                                                 |
| 3   | Auth      | Staff / assistant manager / non-member cannot establish one             | unit, pgTAP, real        | Local PASS: authority policy and assistant PIN denial                                                      |
| 4   | Auth      | Employee PIN on the ordinary pad never creates a management session     | unit, e2e                | Local PASS                                                                                                 |
| 5   | Auth      | Pair/revoke behaviour intact; PIN limiter and collision handling intact | existing + new           | Local PASS: existing unit/pgTAP, new shared verifier cases                                                 |
| 6   | Workspace | Owner selects authorised workspace; unauthorised id denied              | pgTAP, unit, real        | Local PASS: pgTAP denied foreign location; browser selected same-org branch                                |
| 7   | Workspace | Manager and staff cannot switch                                         | pgTAP, real              | Local PASS                                                                                                 |
| 8   | Workspace | Device registration unchanged; later employee clock-in uses it          | pgTAP, e2e               | Local PASS                                                                                                 |
| 9   | Toggle    | Default off; owner on/off; audited; manager cannot change it            | pgTAP, unit              | Local PASS                                                                                                 |
| 10  | Toggle    | Enabled manager limited to own branch; disable cuts live session        | pgTAP, real, e2e         | Local PASS: manager toggle revision prevents re-enable resurrection                                        |
| 11  | Session   | Logout/expiry/revoked device/deactivated user remove authority          | pgTAP, real, e2e         | Local PASS: database idle and absolute cap, logout, deactivation and revoke; browser logout/manager denial |
| 12  | Isolation | Forged/stale workspace, cross-org, cross-location denied                | pgTAP, real              | Local PASS (database RPC boundary); hosted real cross-org probe pending                                    |
| 13  | Privacy   | No management data on PIN screen after logout/refresh                   | component, e2e           | Local PASS                                                                                                 |
| 14  | Shell     | Navigation permission-aware; no Phase 2/3 controls; a11y, 3 viewports   | component, e2e           | Desktop, tablet and mobile local PASS (3/3)                                                                |
| 15  | Hosted    | Hosted DEV real authenticated acceptance                                | manual/real              | BLOCKED: explicit DEV migration approval and Preview KIOSK_SESSION_SECRET binding required                 |

## Consolidated validation

- Isolated Supabase: 106 migrations replayed; 99 pgTAP files / 4,333 assertions PASS, including 50 new management assertions. Full Vitest: 360 files / 4,885 passed / 7 existing skips. Full repository check passed, followed by targeted static/tests after UI corrections. Real Playwright 3/3 and demo kiosk Playwright 3/3 PASS.
- Webpack production build PASS. Default Turbopack could not resolve Next from parent-installed dependencies in the isolated worktree. Exact locked-dependency CI remains required.
- Real browser suite requires `KIOSK_MANAGEMENT_DISPOSABLE_DB=1`, an explicit loopback `LOCAL_SUPABASE_URL` and matching local keys, `APP_PIN_PEPPER` and `KIOSK_SESSION_SECRET`. Run `playwright test --config playwright.kiosk-local.config.ts kiosk-management.local.spec.ts` and discard its dedicated database after the suite. Attendance audit fixtures are immutable and must not be deleted individually.
- No hosted/browser/real-auth PASS may be claimed from local or database tests alone.

## Phase 2 rows

| ID  | Area          | Check                                                                                                                           | Layer         | Result                                                |
| --- | ------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------- |
| 16  | Authorization | Unknown token/device, foreign org employee/session, forged actor, external workspace, disabled module denied                    | pgTAP 0097    | Local PASS (83 assertions)                            |
| 17  | Atomicity     | Bulk add/update/void/clock-out all-or-nothing, failing row named, replay idempotent                                             | pgTAP 0097    | Local PASS                                            |
| 18  | Concurrency   | 20 parallel PIN reservations at limit 5 -> 5 reserved, 15 locked; 4 parallel clock-outs -> 1 success                            | real DB probe | Local PASS (probe, not a committed test)              |
| 19  | Rules         | Overdue boundary 16 h, payroll-frozen add/edit/void blocked, clock-out allowed                                                  | pgTAP, unit   | Local PASS                                            |
| 20  | Calculations  | Periods, dashboard metrics, calendar status, DST-correct timeline, break removal, CSV formula neutralization                    | Vitest (21)   | Local PASS                                            |
| 21  | Browser       | Eight metrics, add, All Clock Out, calendar, timeline, void, direct anon RPC denial; Phase 1 regression + employee clock-in/out | Playwright    | Local PASS 27/27 on desktop, WebKit tablet, mobile    |
| 22  | Hosted        | Hosted DEV authenticated acceptance on the candidate Preview (manager browser workflow, 21 checks)                              | real          | PASS 2026-12-21 (see HANDOFF.md, Phase 2 hosted gate) |
