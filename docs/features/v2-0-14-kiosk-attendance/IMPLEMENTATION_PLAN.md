# V2.0.14 Implementation plan

| Phase | Scope                                                                        | Merge target | Detail                                   |
| ----- | ---------------------------------------------------------------------------- | ------------ | ---------------------------------------- |
| 1     | Kiosk management auth, owner workspace switching, manager toggle, shell      | development  | [P1](phases/P1-FOUNDATION.md)            |
| 2     | Dashboard, calendar, attendance popup/timeline, reports, individual/bulk ops | development  | [P2](phases/P2-ATTENDANCE-WORKSPACE.md)  |
| 3     | Automatic clock-out (settings, dry run, inbox, history) + consolidated gate  | development  | [P3](phases/P3-AUTOMATION-FINAL-GATE.md) |
| 4     | Single Production release                                                    | main         | [P4](phases/P4-PRODUCTION.md)            |

## Phase 1 order of work

1. Migration + pgTAP (sessions, settings, authority function, toggle RPC, audit).
2. Shared PIN-verification helper extracted from `kiosk-clock-actions.ts` (behaviour-preserving; existing tests must stay green).
3. Management session actions + cookie + per-request authority guard.
4. Workspace selection action and owner selector.
5. Settings (manager toggle) UI and shell/navigation.
6. Tests: unit, pgTAP, real-JWT/real-identity, focused Playwright (desktop/tablet/phone).
7. One consolidated local gate, PR, exact-head CI, owner-authorised hosted DEV migration + acceptance, merge to `development`.

## Parent tracking

One parent GitHub issue for V2.0.14 with phase checklists; to be created only after searching for an existing one (none found in open PRs; issue search pending write access to the tracker).
