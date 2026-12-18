# V2.0.14 Phase 1 test matrix

Result values: PASS / FAIL / BLOCKED / NOT EXECUTED. Nothing below is executed yet.

| #   | Area      | Case                                                                    | Layers                   | Result                                   |
| --- | --------- | ----------------------------------------------------------------------- | ------------------------ | ---------------------------------------- |
| 1   | Auth      | Employee PIN login and clock/break/report unchanged                     | existing unit + e2e      | NOT EXECUTED                             |
| 2   | Auth      | Owner establishes a management session                                  | unit, real-identity, e2e | NOT EXECUTED                             |
| 3   | Auth      | Staff / assistant manager / non-member cannot establish one             | unit, real-identity      | NOT EXECUTED                             |
| 4   | Auth      | Employee PIN on the ordinary pad never creates a management session     | unit, e2e                | NOT EXECUTED                             |
| 5   | Auth      | Pair/revoke behaviour intact; PIN limiter and collision handling intact | existing + new           | NOT EXECUTED                             |
| 6   | Workspace | Owner selects authorised workspace; unauthorised id denied              | pgTAP, unit, real        | NOT EXECUTED                             |
| 7   | Workspace | Manager and staff cannot switch                                         | unit, real               | NOT EXECUTED                             |
| 8   | Workspace | Device registration unchanged; later employee clock-in uses it          | pgTAP, e2e               | NOT EXECUTED                             |
| 9   | Toggle    | Default off; owner on/off; audited; manager cannot change it            | pgTAP, unit              | NOT EXECUTED                             |
| 10  | Toggle    | Enabled manager limited to own branch; disable cuts live session        | real-identity, e2e       | NOT EXECUTED                             |
| 11  | Session   | Logout/expiry/revoked device/deactivated user remove authority          | pgTAP, real, e2e         | NOT EXECUTED                             |
| 12  | Isolation | Forged/stale workspace, cross-org, cross-location denied                | pgTAP, real              | NOT EXECUTED                             |
| 13  | Privacy   | No management data on PIN screen after logout/refresh                   | component, e2e           | NOT EXECUTED                             |
| 14  | Shell     | Navigation permission-aware; no Phase 2/3 controls; a11y, 3 viewports   | component, e2e           | NOT EXECUTED                             |
| 15  | Hosted    | Hosted DEV real authenticated acceptance (after authorised migration)   | manual/real              | BLOCKED (owner approval, code not built) |

A hosted/browser/real-auth PASS may not be claimed from unit or database tests alone.
