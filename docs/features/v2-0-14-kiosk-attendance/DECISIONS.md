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
