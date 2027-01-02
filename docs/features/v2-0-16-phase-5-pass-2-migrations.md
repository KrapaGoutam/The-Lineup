# V2.0.16 Phase 5, Pass 2: migrations, rollout and recovery

Branch `feature/v2-0-16-phase-5` (local, unpushed at the time of writing). **Nothing here has been applied to hosted DEV or Production.** No hosted data operation has been run.

Local ledger after a clean `supabase db reset`: **115 migrations, latest `20270104110000`** (110 baseline, latest `20261230090000`, plus the five below). Verified with `select count(*), max(version) from supabase_migrations.schema_migrations`.

| #   | Filename                                                    | Purpose                                                                                              |
| --- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | `20270103090000_v2_0_16_floor_descriptor.sql`               | F1: nullable `locations.floor_descriptor`, validator, guard trigger, `location_floor_descriptor_set` |
| 2   | `20270103100000_v2_0_16_finance_01_atomic_payroll_rpcs.sql` | FIN: seven atomic payroll RPCs and the idempotency-key table                                         |
| 3   | `20270104090000_v2_0_16_e1_chore_next_run_config.sql`       | E1: frozen run requirements, progress and tick read them                                             |
| 4   | `20270104100000_v2_0_16_e2_chore_board_delete_unused.sql`   | E2: `chore_board_delete_check`, `chore_board_delete_unused`                                          |
| 5   | `20270104110000_v2_0_16_e3_chore_open_run_correction.sql`   | E3: `chore_run_corrections`, `chore_run_correct`                                                     |

Data operations (NOT migrations, never auto-applied): `supabase/data-ops/v2-0-16-monks-floor/` (D1 coordinates, F1 descriptor). Each has an apply script, an inverse script, exact row assertions and a local rehearsal test.

All five are additive. None drops, renames or rewrites populated data. All are safe to apply before the app (old app keeps working) except where stated.

## 1. F1 floor descriptor

- **Forward compatibility:** one nullable column; a location with no descriptor renders exactly as before. The old app ignores the column.
- **Deployment order:** migration first, then app. App before migration is also safe: the descriptor read is best-effort and falls back to "none".
- **Authorization / RLS:** clients cannot write the column (guard trigger, `42501`); only `location_floor_descriptor_set` (SECURITY DEFINER, authorizes first: Overall owner/manager or org owner/general manager) can. Every form key is scoped to `dining_tables` of that location.
- **Concurrency:** a single-row update; idempotent.
- **Data preservation:** no existing row changes.
- **Bug found and fixed in rehearsal:** the guard trigger resolved `private.floor_descriptor_valid` at plan time, breaking every direct `service_role` insert into `locations` (no USAGE on `private`). Nested the `IF`.
- **Rollback limits:** do not drop the column once a descriptor is stored. Roll back by application rollback or by `inverse-descriptor.sql`.
- **Recovery:** `inverse-descriptor.sql` restores the recorded prior value exactly.

## 2. FIN atomic payroll RPCs

- **Forward compatibility:** new functions and one table (`payroll_operation_keys`, RLS on, no client privilege). `unconfirm_payroll_payment` is untouched. The new path is behind `PAYROLL_ATOMIC_RPC=true` (server env, read per call); **off by default** means the legacy code path is byte-identical.
- **Deployment order:** migration, then app, then (separately approved) the flag. Never the flag before the migration.
- **Authorization / RLS:** same gates as the legacy path (`payroll_can_manage_period` plus the module policy); a missing and an unauthorized period give the identical message. `attendance_financial_activation` is not touched.
- **Transaction / concurrency:** every mutation and its audit row commit or fail together (proved with a blocking trigger on `audit_events` for all six operations). Period row is locked `FOR UPDATE`. Parallel double-confirm: exactly one effect. Parallel duplicate submits with one key: one row.
- **Compatibility:** real-JWT test drives the legacy and the atomic paths through the app's own data layer and compares money, status and audit trail. The legacy data layer is lenient on a repeat confirm or lock (the action layer blocks it) and audits it twice; the RPCs reject both in the database. This is the intended improvement.
- **Data preservation:** no historical row is rewritten. Balance formula unchanged.
- **Rollback limits:** turn the flag off (instant, no data change). Do not drop `payroll_operation_keys` (it records what was already applied).
- **Recovery:** flag off; rows written through the RPCs are ordinary `payroll_payments` / `payroll_adjustments` / `audit_events` rows.

## 3. E1 Chore Wheel edits apply to the next run

- **Model:** when a run opens its required cells are frozen in `chore_cycle_requirements`. Progress, completion, ticking and the closing snapshot read it. The live structure is the template for the next run. A run on which nothing has yet been recorded still adopts edits (otherwise a new board could not be set up).
- **Forward compatibility:** existing open runs are backfilled from the live structure at apply time, so nothing changes for them. Closed runs untouched.
- **Deployment order:** **migration before app.** The new app reads `chore_cycle_requirements`; against an un-migrated database the extra read errors and the board read returns null. The old app on a migrated database keeps working but its progress numbers ignore the frozen set (it counts live structure), so do not run the old app for long after applying.
- **Authorization / RLS:** table is read-only for clients behind `chore_board_visible`. `chore_cell_set` keeps its signature, ACL and authority rules; a retired person's own column can no longer be ticked by that person, management still can.
- **Concurrency:** ticks share-lock the board, then lock the run; structure edits take the board `FOR UPDATE` and the re-freeze locks the run after it. Same order everywhere.
- **Behaviour change (intended):** removing a chore or person mid-run no longer shrinks or completes the run. Five existing pgTAP assertions that encoded the old live-edit behaviour were rewritten with the reason stated.
- **Rollback limits:** safe to leave in place. An app rollback leaves the table unused.
- **Recovery:** `chore_cycle_requirements` is derivable; to resync an open run, delete its rows and call `private.chore_cycle_freeze_requirements(<cycle>)` as the table owner.

## 4. E2 delete an unused chore board

- **Eligibility (server, same transaction, board and run locked):** no finished run, snapshot, completion, correction, or check/uncheck/close/correction event. The single open run every board starts with does not count.
- **Audit retention:** `chore_events` stays append-only for every direct delete (proved). The only deletion is the existing FK cascade from `chore_boards`, which only this SECURITY DEFINER RPC can start. Before the cascade the board's configuration and a digest of its event log are written to `audit_events` (`chore_board_deleted`), which no client can rewrite. Nothing was weakened, disabled or bypassed.
- **Forward compatibility / order:** additive functions only; migration, then app.
- **Rollback limits:** a deleted board cannot be restored, only re-created from `audit_events.before_state`. Remove the UI button to stop deletions.
- **Concurrency:** delete versus first tick resolves to exactly one outcome (5 real-session rounds).

## 5. E3 correct the open run

- One table (`chore_run_corrections`, append-only, manager read) and one RPC. Manager authority from `private.chore_board_authorize`. Reason 3-300 characters. The original `cell_checked` event is kept; an undo removes only the current-state row and appends events plus a correction row.
- **Rejected with nothing written:** non-manager, wrong location, stale run, cell outside the run, cell already in the requested state, any-one conflict. A retry with the same request key answers `duplicate`.
- **Bug found by the real-session race test and fixed:** the key was checked before the run lock, so two parallel copies of one request made the second fail instead of answering `duplicate`. Re-checked under the lock.
- Closed runs keep `chore_cycle_correct`; this path never reopens history.
- **Rollback limits:** keep the table (evidence). Stop calling the RPC by removing the UI button.

## Hosted DEV application (requires separate approval; not done)

1. Backup + restore rehearsal from the recorded DEV ledger (110) to 115 (existing tooling pattern).
2. Apply migrations 1-5 in filename order.
3. Deploy the app.
4. Data operations D1 and F1 separately, each with its recorded before-state, exact-row assertions and inverse.
5. `PAYROLL_ATOMIC_RPC` stays off until a separate financial-activation approval.
