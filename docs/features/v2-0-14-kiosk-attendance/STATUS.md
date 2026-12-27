# V2.0.14 status (2026-12-19)

| Item               | State                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Phase 1 P1-A, P1-B | Approved; Gate 0 current identities/heads/ledgers confirmed and DEV/PROD URL separation verified                         |
| P1-C to P1-F       | Local code and migration implemented; database and unit coverage pass, real browser verification in progress             |
| P1-G               | Independent focused security review and local quality gates PASS                                                         |
| P1-H               | Local, CI and hosted DEV acceptance PASS; PR #367 merging into development                                               |
| Phase 2 / 3 / 4    | Not started                                                                                                              |
| Hosted DEV / PROD  | DEV ledger 106 (migrated and accepted); PROD 105, unchanged                                                              |
| Owner approval     | D-1..D-4 approved; hosted DEV stage approved 2026-12-19 and completed                                                    |
| Preview            | Branch-scoped KIOSK_SESSION_SECRET bound for the feature branch only; acceptance run on dpl_Ag5sXj9k7iadTgG3XB21usvw5Xyo |

See [HANDOFF.md](HANDOFF.md) for evidence and next steps.

## Phase 2 update (2026-12-21)

| Item        | State                                                                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 2     | Implemented locally on `feature/v2-0-14-p2-attendance-management`; plan approved by owner 2026-12-21                                                                                        |
| Local gates | npm run check PASS; Vitest 361 files PASS; clean-database pgTAP replay (107 migrations) PASS incl. 83 new assertions; webpack build PASS; Playwright 27/27 (desktop, WebKit tablet, mobile) |
| Hosted DEV  | NOT started. Migration `20261221090000`, Vercel Preview secret and a synthetic acceptance organization each need the owner's consolidated authorization                                     |
| PROD        | Ledger 105, unchanged                                                                                                                                                                       |
| Phase 3 / 4 | Not started                                                                                                                                                                                 |

## Phase 3 update (2026-12-27)

| Item        | State                                                                                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 3     | Implemented locally on `feature/v2-0-14-p3-auto-clock-out`; plan and D-1..D-9 approved by owner 2026-12-27; dependency security merged first (PR #369, audit 0)              |
| Local gates | check PASS; Vitest 4,952; pgTAP 101 files / 5,144 / 0 failures; cold webpack build PASS; Playwright 30/30 (desktop, WebKit tablet, mobile); axe 0 violations                 |
| Review      | Independent read-only security review: no P0/P1; five P2 fixed, two accepted and documented                                                                                  |
| Hosted DEV  | Gate PASSED 2026-12-27: backup, isolated rehearsal, migration applied (ledger 108), real `pg_cron` acceptance, then scheduler unregistered and every switch off (HANDOFF.md) |
| PROD        | Ledger 105, unchanged. `main` untouched. Phase 4 not started                                                                                                                 |
