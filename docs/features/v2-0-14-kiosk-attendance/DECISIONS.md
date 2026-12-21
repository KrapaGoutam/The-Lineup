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
