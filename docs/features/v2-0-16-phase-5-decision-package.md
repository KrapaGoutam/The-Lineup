# V2.0.16 Phase 5 - consolidated database and financial decision package

Branch `feature/v2-0-16-phase-5` (local, from `8c17f9e9`). Written 2027-01-02. Nothing below is implemented. No migration file exists, none is applied anywhere, and no hosted data is touched. Sources reused, not re-audited: Phase 4A floor plan (coordinate table in section 5 and the data gate in section 6), `V2.0.16-DATABASE-AND-MIGRATION-IMPACT.md`, `FINANCE-01-PLANNING-ITEM.md`, and Phase 4B requirements (E1/E2/E3).

## 1. One package, five independent changes

Each item is its own migration or data operation. Each is independently identifiable and reversible. Five of the six are migrations (F1, FIN, E1, E2, E3) and D1 is a data operation with no ledger row, so the ledger goes from 110 to 115 (or 114 without F1).

| ID  | Change                                                                                                                                                                                                                                                                          | Kind                                                     | Migration name (proposed)                | Rollback                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| D1  | Correct the 27 Monk's table coordinates (T1-T19, B1-B8)                                                                                                                                                                                                                         | one-off data UPDATE, manual apply route, NOT a migration | none                                     | inverse UPDATE captured from live values just before (byte-identical restore)                                  |
| F1  | Optional floor descriptor: one nullable `jsonb` on `locations` (versioned: `outline` polygon, `counters[]`, `tableForms{label->booth/table/stool}`); absent = today's derived geometry                                                                                          | additive column                                          | `..._floor_descriptor.sql`               | drop the column (no data elsewhere depends on it)                                                              |
| FIN | FINANCE-01: seven atomic SECURITY DEFINER RPCs (lock, unlock, record payment, edit draft payment, delete draft payment, confirm payment, record adjustment), each writing the domain row and its `audit_events` row in ONE transaction, modelled on `unconfirm_payroll_payment` | additive functions                                       | `..._finance_01_atomic_payroll_rpcs.sql` | app flag back to the legacy path, then a drop-functions migration; no data to restore                          |
| E1  | Chore next-run-only structural edits: pending-change store applied at run rollover, plus the fix for the last-chore-removed completion hazard                                                                                                                                   | additive table + replace 2 private functions             | `..._chore_e1_pending_structure.sql`     | restore prior function bodies; drop pending table (empty or reapplied first)                                   |
| E2  | Safe deletion of an unused board (no run, completion or correction ever exists)                                                                                                                                                                                                 | new RPC                                                  | `..._chore_e2_delete_unused_board.sql`   | drop the RPC (a deleted board is recoverable only from backup; the guard makes this loss-free by construction) |
| E3  | Authorized active-run correction (manager/owner, reason required)                                                                                                                                                                                                               | new RPC, append-only record in `chore_cycle_corrections` | `..._chore_e3_active_run_correction.sql` | drop the RPC; the corrections rows are history and stay                                                        |

## 2. What each must preserve

- **D1 / F1:** table identities, labels, sequence, assignments, events, undo targets, history boards; a second organization with the same 27 labels stays unchanged; stored coordinates never change from display rotation. Method: one transaction, abort unless exactly 27 rows change, idempotent second run = 0 rows.
- **FIN:** `gross = round(hours x rate)` in integer cents; `balance = gross - confirmed payments - adjustments`; signed adjustments; draft payments excluded; overpayment allowed; confirmed payments immutable; snapshots frozen once a payment exists; adjustments append-only (reason 3-500); unlock reason required; roles owner / general manager / shift manager; RLS `payroll_can_manage_period`; actor derived from `auth.uid()`, never from arguments; idempotent on a client key; error codes map to the current UI messages; native generation stays behind default-OFF `attendance_financial_activation`. Today: confirm has no safe rollback if the audit insert fails, adjustments persist even if the audit insert fails, lock/unlock rely on compensating UPDATEs (`payroll-data.ts` lines 97-125, 853-955).
- **E1-E3:** recurrence, automatic completion, continuous reset, snapshots, one-open-run, expected-run validation, immutable history (`chore_events` append-only, snapshots frozen), stale-run protection, existing manager active-cell authority (`20261123090000`). E2 guard: zero rows in `chore_cycles`, `chore_completions`, `chore_cycle_corrections`; it writes an `audit_events` row so the deletion itself is recorded. E2 design risk to settle in the rehearsal: the append-only trigger on `chore_events` versus the board's own creation events.

## 3. Proposed sequence (each step gated on the previous)

1. Local: write the migrations, pgTAP per RPC (success, authorization refusal, cross-org and cross-location, audit failure rolls back everything, double-confirm race, golden cases for rounding / signed adjustments / overpayment), chore concurrency tests, D1 rehearsal with a second-organization isolation check.
2. Local isolated rehearsal on a restored copy: apply all in order; run the inverse of each; digest the untouched tables before and after.
3. Hosted DEV (separate authorization, Pass 3): backup, isolated restore rehearsal, apply in the order F1, FIN, E1, E2, E3, then D1; acceptance after each.
4. Production (separate authorization): DPAPI backup, restore rehearsal, apply the same order; app deploy after the functions exist (functions first, then the app), FIN behind a flag that starts OFF and is switched on only after DEV-equivalent verification.

Rollback order is the reverse. Each step has its own inverse (section 1). The deploy-migrations workflow is stale, so the manual apply route is used.

## 4. Exact approvals requested now (answer once)

1. Implement D1 (coordinates; data only, local rehearsal first). **Recommended: yes.** The coordinate table is in the Phase 4A plan; the overlay render is the owner's visual check.
2. Implement F1 (floor descriptor column). **Recommended: yes**, because walls, booths and chairs cannot be derived from coordinates; it is one nullable column with a derived fallback.
3. Implement FIN (seven RPCs, flag-gated). **Recommended: yes.** It changes how financial writes are made, not any amount or rule.
4. Implement E1, E2, E3. **Recommended: yes**, but confirm the E3 meaning: "a manager may correct the OPEN run (cell state or structure) with a required reason, recorded in `chore_cycle_corrections`; closed runs stay immutable". If you mean something else, say so.
5. Confirm Print Management stays owner-only.

Not requested and not implied: hosted DEV apply, Production apply, activation of `attendance_financial_activation`, SD-01.

## 5. Pass 1 frontend corrections already done (local commits on this branch)

- Inventory Columns panel: focus moves in on open, Tab wraps inside it below `lg` (modal sheet), focus returns to the Columns button on close; 2 new tests.
- Floor "Turn" is remembered per browser and per location (display only); 2 new tests.
- Picker after session expiry: a refused switch with `unauthenticated` now says "Your session has expired", offers Sign in again as the primary action, and never shows the misleading "current location unchanged, try again" that made retries look frozen. Root cause of the reported freeze is still not confirmed against a real session (section 6).
- Print Management: optional columns for the Attendance report (Day) and the Kiosk timesheet (Status, Break); required columns can never be hidden (enforced in `resolveReportLayout`; the page emits hide rules only for optional ids). The Payroll statement and Tips report have no optional columns (every column is financial); they stay page-setup only.
- Chore Wheel Board editor: the four areas (chores, rules, people, access) are separate bordered panels.
- Recipe filters: the only filter before 4E was the existing filter mode (all / popular / on menu), unchanged; no category filter existed, so nothing to restore.
- Workforce e2e (tasks, chore wheel, schedule, checklists): 98 passed on all three projects, so the unexplained Phase 4B browser failure did not reproduce; it stays OPEN as "not reproducible; original symptom unrecorded".
- Kiosk auto clock-out review: 233 kiosk unit tests and the kiosk e2e pass; the local-stack spec `kiosk-auto-clock-out.local.spec.ts` needs the local Supabase stack and runs in the Pass 2 acceptance cycle.
- Authentication rules, financial calculations and data authorization are unchanged.

## 6. Remaining prerequisites

- **Runtime (Pass 2):** local Supabase stack for the migrations, pgTAP, the kiosk local spec and populated Payroll / Inventory / Cooler / Recipe flows; full production build and the integrated regression; WebKit tablet; cumulative performance against V2.0.15.
- **Hosted DEV (Pass 3, separate authorization):** populated Payroll, Inventory and Cooler, multi-workspace session expiry with a real second-organization account, Chore Wheel enhancements, the corrected physical floor, kiosk auto clock-out.
- **Owner-performed manual checks (one checklist in Pass 3):** real-device touch and rapid-tap, real-iPad management pinch-zoom, screen reader and keyboard, physical printer (Letter and A4, both orientations, Print Management output).
