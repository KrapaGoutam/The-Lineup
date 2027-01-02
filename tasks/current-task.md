# V2.0.16 Phase 5 - Pass 1 (2027-01-02)

Branch feature/v2-0-16-phase-5 (local). See docs/features/v2-0-16-phase-5-decision-package.md.

- [x] Columns panel focus, floor Turn per browser+location, expired-session picker, optional print columns, Board editor panels
- [x] Decision package written (D1, F1, FIN, E1, E2, E3)
- [x] Owner approval of the package; Pass 2 implemented and integrated local acceptance complete
- [ ] Push, ONE PR into feature/v2-0-16-revamp, CI on the exact head, Preview DEV-only check, conditional merge (never development/main)

## Current State & Next Step

Pass 2: D1, F1, FIN, E1, E2, E3 implemented and committed locally on feature/v2-0-16-phase-5 (nothing pushed). Migrations 20270103090000, 20270103100000, 20270104090000, 20270104100000, 20270104110000; local ledger 115; full pgTAP 108 files / 4,810 assertions PASS. Real-session suites pass (payroll-atomic 5, chore-wheel-v2-016-e 6, floor-data-ops, chore 013/013-c). Docs: docs/features/v2-0-16-phase-5-pass-2-migrations.md. REMAINING: remaining local real-DB checks (inventory/cooler, recipes, kiosk auto-clock-out spec, session recovery), ONE integrated acceptance cycle (format/lint/tsc, clean build, Playwright desktop/tablet/mobile + WebKit, a11y, perf vs V2.0.15), workflow/preview safety inspection, push, ONE PR into feature/v2-0-16-revamp, CI, conditional merge, then the 11-point report. Do not start Pass 3 / hosted / activation.

---

# V2.0.16 Phase 4F - Settings, Team, Auth, Workspace, Print Management (2027-01-02)

Branch feature/v2-0-16-p4f-settings-auth-print. See docs/STATUS.md.

- [x] Option B sign-in + keypad, PIN enrollment/change, picker marks + bounded recovery
- [x] Settings grouping, Team Actions menu, Organization marks
- [x] Print Management (owner-only, per-browser) + Customize print + page setup on all print surfaces
- [x] Unit, e2e (3 projects), screenshots, bundle; sign-in scroll-shift fixed
- [ ] Push, PR into feature/v2-0-16-revamp, CI, Preview DEV-only check, conditional merge

## Current State & Next Step

All code committed locally. Next: push, open PR, wait for CI, verify Preview, merge if conditions hold. Then stop; Phase 5 readiness register is in docs/STATUS.md.

---

# V2.0.16 Phase 4E (merged, PR #382)

---

# V2.0.16 Phase 4D - Staff Kiosk and Kiosk Management (2026-12-31)

Branch feature/v2-0-16-p4d-kiosk. See docs/STATUS.md.

- [x] Staff Kiosk restyle (pairing, PIN, attendance, break, timesheet) with portrait/landscape/phone layouts
- [x] Inline Clock Out confirmation, one idempotency key per attempt, duplicate protection (unit + component tests)
- [x] Kiosk Management restyle (side nav, Dashboard, Attendance, Bulk, Calendar, Timeline), scoped light theme
- [x] Pinch-zoom on /kiosk/manage only
- [x] Local real-DB kiosk suites (desktop, mobile, WebKit tablet), screenshots, perf and bundle
- [ ] CI on exact head, Preview DEV-only check, conditional merge into feature/v2-0-16-revamp

## Current State & Next Step

PR into feature/v2-0-16-revamp. Next: wait for CI, verify Preview, merge if all conditions hold. Phase 4E not started.

---

# V2.0.16 Phase 4C - FINAL COMPLETION pass done (2026-12-31)

Branch feature/v2-0-16-p4c-attendance-finance-reports. See docs/STATUS.md.

- [x] Attendance workspace (Overview/Records/Calendar, day detail, grouped records)
- [x] Tips presentation, Payroll adjustment labels, print numerals
- [x] Targeted tests, local real-DB attendance suite, cold build
- [x] Owner-requested completion pass (visual comparison, Payroll local populated verification, print outputs, mobile real clicks)
- [ ] Phase 5: hosted populated Payroll verification, physical printer, unexplained Phase 4B browser failure stays open

## Current State & Next Step

PR open into feature/v2-0-16-revamp. Next: owner review.

---

# V2.0.16 Phase 4B - COMPLETE, closeout (2026-12-31)

Phase 4A merged (0f176e7). 4B refinements done (mobile Tasks view sheet, Board editor, All boards selector, continue-to-run card). Details and open items in docs/STATUS.md. Next: Phase 4C only after owner authorization.

## (previous) Phase 4A - IMPLEMENTED (2026-12-31)

Record: `docs/features/v2-0-16-phase-4a-dashboard-allocation.md`. Branch `feature/v2-0-16-p4a-dashboard-allocation`.

- [x] Operations Command Center (Needs attention from Low Stock only)
- [x] Generic floor renderer; label-keyed layout hacks removed (D-FL-1, D-FL-3)
- [x] Host Stand view bar, contextual tray, End & assign shortcut, floor Turn
- [x] Targeted unit, browser (3 profiles), real two-client tests
- [ ] Owner review and merge decision (do not merge without approval)
- [ ] Separate approvals: location-scoped coordinate correction (FLOOR-DATA), floor descriptor (D-FL-2)

## Current State & Next Step

PR open into `feature/v2-0-16-revamp`. Next: owner review. Do not start Phase 4B before 4A is reviewed.

---

# V2.0.16 Phase 3 - Shared design foundation - INTEGRATED (PR #377, merge `89bfb14`, 2026-12-31); V2.0.16 not released

Record: `docs/features/v2-0-16-phase-3-foundation.md`. Branch `feature/v2-0-16-p3-foundation` (from `feature/v2-0-16-revamp`, from `origin/development` 6147ca3). NOT pushed, no PR opened, nothing deployed, no migration.

- [x] G0: fetched; origin/main 56b91b5 and origin/development 6147ca3 unchanged from the audited values; no branch collision; local-only closeout docs left untouched
- [x] Baseline on locked dependencies (`npm ci`, owner-approved; package files unchanged): format, lint, typecheck, 373 files / 4,984 tests, build, bundle sizes, runtime timings, 70 screenshots
- [x] Geist Sans and Mono self-hosted with `next/font/local`; verified WOFF2 + SIL OFL; loaded in the browser, no third-party font request
- [x] One token set (Review 1 palette + Review 2 corrections); `--input` is the >= 3:1 control border
- [x] Found and fixed a latent bug: the unlayered `* { border-color }` rule overrode every Tailwind border colour class; moved to `@layer base`
- [x] Shared primitives, shell classes, print layout contract; login keypad now uses the shared NumericKeypad
- [x] Gates: format, lint, typecheck, 377 files / 5,040 tests, cold build
- [x] Browser regression run on the final tree (production demo build): desktop 368/368, host-tablet 367 passed + 1 skipped, server-mobile 361 passed + 7 skipped. The earlier bar-inventory-import double-click failure is fixed (see remediation below); the original test passed 12/12 on server-mobile.
- [x] Remediation: shared dialog click-through guard (`swallow-repeat-clicks.ts`, wired in `use-native-dialog.ts`) + unit tests + e2e no-open-dialog assertion
- [x] Performance investigation recorded (no code change needed; see the feature record)
- [x] Owner review and approval (2026-12-30 report; 2026-12-31 merge authorization)
- [x] Pushed `feature/v2-0-16-revamp` then `feature/v2-0-16-p3-foundation`; PR #377 opened; CI run 52881369517 green on head `743c114`
- [x] PR #377 merged into `feature/v2-0-16-revamp` (merge commit `89bfb140cf150966b1ba82fea3e888b938f1fe5a`); `development` 6147ca3 and `main` 56b91b5 verified unchanged; no Production deployment, no database workflow
- [ ] Phase 5: real-device touch testing, screen-reader/physical passes, cumulative V2.0.15 performance comparison

## Current State & Next Step

Phase 3 is integrated into `feature/v2-0-16-revamp` (`89bfb14`). V2.0.16 is NOT released; hosted DEV and Production acceptance are not done. Phase 4A is PLANNED ONLY (gitignored planning set in `docs/testing/v2-0-16-phase-2b/`: PHASE-4A-\* records and `CLAUDE-CODE-PHASE-4A-IMPLEMENTATION-PROMPT.md`); no 4A code exists. Next: owner reviews the 4A plan and decisions D-FL-1/2/3, D-DB-1 and gives an explicit 4A implementation authorization. Do not start 4A-4F before that.

---

# V2.0.15 Phase 3B - Production release - DONE (2026-12-29)

Record: `docs/features/v2-0-15-stability-performance/PHASE3B-RELEASE-RECORD.md`. PROD ledger 110, DEV ledger 110, main `56b91b5b`, Production deployment `dpl_9KrzBjLGgm9ZmEUEVLNQJXLBoScQ` READY. App rollback target: `dpl_RB21eReqTroLrvs4E1udcriTmSCm`.

- [x] Preflight, migrations 1 and 2 (step-checked), catalog verification, PR #376 merged, deployment verified, unauthenticated smoke, scheduler preserved
- [ ] Owner: authenticated smoke and Allocation check (checklist in the record)
- [ ] Owner: version-level issue decision (none titled V2.0.15 exists); V2.0.16 not started

## Current State & Next Step

Nothing pending in Production. Do NOT re-run the migrations.

# V2.0.15 Phase 3A — Production release readiness — CONDITIONAL READY, draft release PR (development -> main)

Package: `docs/features/v2-0-15-stability-performance/PHASE3A-RELEASE-PACKAGE.md`. Evidence (encrypted/non-sensitive) in `%LOCALAPPDATA%\TheLineup-PROD-Backups\V2-0-15-RELEASE-20261229\`; tooling in `Restaurent\_release-backups\prod-v2015-tooling-2026-12-29\`.

- [x] Checkpoint verified (SHAs, ledgers 108/110, deployments, CI, 2 pending migrations + SHA-256)
- [x] Fresh encrypted PROD backup, isolated restore (row-level equal), 108 -> 110 rehearsal, 5 recovery scenarios, 2,076-pair authz equivalence
- [x] Cross-browser demo matrix (4 projects), pgTAP 103/4,673, real-JWT per-file suites, kiosk UI 30/30, security + CWV + concurrency evidence
- [ ] F-04 hosted Allocation walk (synthetic org has no floor layout); Safari / screen reader / physical device; CSP (separate enhancement)
- [ ] Owner approval for Phase 3B (migrations first via apply-prod-v2015.mjs 1..2, then merge release PR). NOT granted. Nothing was applied to Production.

## Current State & Next Step

Phase 3A finished; wait for the owner's explicit approval of Phase 3B. Before applying: pin the release SHA in `apply-prod-v2015.mjs`, run `plan` and `verify`, re-run `verify-backup.ps1` for drift.

---

# V2.0.15 Phase 2 — Production hardening — GATES PASSED, merging to development (2026-12-29)

Phase 2 checkpoint 3 (2026-12-29): migration 20261230090000 APPLIED to hosted DEV (ledger 110, PROD 108); verification, performance, assessments and final gate in PHASE2-PROGRESS.md sections 8-9 and PHASE2-READINESS.md. Phase 3 not started.

Branch `feature/v2-0-15-production-hardening` (worktree `.tmp/v2-0-15-p2`), draft PR #375 into development, base d37d69a5. Production / main untouched (PROD 108, main 4927f69f). DEV ledger 109. Full record: docs/features/v2-0-15-stability-performance/PHASE2-PROGRESS.md.

- [x] Checkpoint verified (dev d37d69a5, main 4927f69f, ledgers, worktree)
- [x] History bottleneck root cause (client queue + server data phase + per-row RLS, measured)
- [x] F-06 request-scoped getUser memo (app-level; Auth-server reduction not measured)
- [x] F-01 module availability refresh bounded (unit-tested; hosted hung-refresh check not run)
- [x] Chore Wheel stale test fixed; race test passes; local DB container resolver; pgTAP 0098 port fix
- [x] Migration 20261230090000 written + pgTAP 0100 + local timing (49x); full pgTAP and local task suites pass
- [ ] Hosted DEV migration: fresh backup, isolated restore, rehearsal 109->110, OWNER APPROVAL, apply, re-measure
- [ ] History client: single action for feed + runs; focus refresh must not queue ahead
- [ ] F-04, F-07/F-08, bundle, security/dependency, scalability, reliability, observability, checklist reconciliation
- [ ] Consolidated final gate, exact-head CI, Preview, review, merge to development

## Phase 2 checkpoint 2 (2026-12-29): independent RLS review PASS; DEV backup + isolated 109->110 rehearsal PASS; awaiting owner apply approval for 20261230090000 (SHA da5ac2a1...3200). Next: stop open-time snapshot actions queueing ahead of History, F-04, F-07/F-08, final gate. See PHASE2-PROGRESS.md sections 6-7.

## Current State & Next Step

Everything above [x] is committed and pushed (HEAD f01f096 + this docs commit). NEXT: prepare the backup/rehearsal for migration 20261230090000 (adapt the Phase 1 scripts in %LOCALAPPDATA%\TheLineup-DEV-Backups\V2-0-15-P1-20261228, baseline ledger 109) and ask the owner for apply approval. supabase/config.toml is locally modified (uncommitted, do not add).

---

# V2.0.15 Phase 1 — Stability and Performance — owner-accepted CONDITIONAL PASS, hosted module acceptance PASS, merge to development in progress

Branch `feature/v2-0-15-stability-performance` (worktree `.tmp/v2-0-15-p1`), base development 29cf2b1d. Production / main untouched. DEV ledger 109 (two read-path indexes). Evidence: docs/features/v2-0-15-stability-performance/PHASE1-CLOSEOUT.md.

- [x] Audit reuse and checklist (HANDOFF.md)
- [x] F-01 bounded waits + root boundaries
- [x] F-02 exact-count paging
- [x] F-03 parallel snapshots (sweeps relocation deferred)
- [x] F-09 indexes migration + pgTAP 0099 (local only)
- [x] F-05 partial (two lazy views)
- [x] Local gates: check, Vitest, build, Playwright desktop, pgTAP, real-JWT suites
- [x] Push, PR, DEV backup + isolated rehearsal + apply (108->109), hosted recovery acceptance, measured comparison
- [x] Owner accepted CONDITIONAL PASS; synthetic DEV modules + hosted acceptance + PIN sign-in verified
- [ ] Exact-head CI green on the final head, merge to development, post-merge smoke. NEXT: Phase 2 planning (not started)
- [ ] Owner decisions: hosted migration, F-04/F-06 follow-up

## Current State & Next Step

Push the branch and open the PR into development; wait for exact-head CI. Do not apply the migration to hosted DEV without owner approval.

---

# V2.0.14 Phase 4 — COMPLETE (Production released, scheduler ON, 0 workspaces)

- [x] Phases 1-3 merged; Phase 4 backup, restore, rehearsal, migrations (ledger 108), PR #371 (main 4927f69f), Vercel READY
- [x] Owner authenticated smoke confirmed; approvals 3 and 4 executed; two real no-op ticks (137, 138)
- [x] Issue #366 closed
- Approval 5 (any workspace) NOT granted: owner enables a location via Settings.

## Current State & Next Step

Nothing in progress. Next version not started. Kill switch: HANDOFF "Scheduler activation".

---

# V2.0.14 Phase 3 — Automatic clock-out — HOSTED DEV ACCEPTED, MERGING TO DEVELOPMENT

Branch `feature/v2-0-14-p3-auto-clock-out` (worktree `.tmp/v2-0-14-p3`), one PR to `development`. Owner approved plan + D-1..D-9 on 2026-12-27. Issue #366 stays OPEN (Phase 4). Do not touch Production or `main`.

- [x] D-7 dependency security: PR #369 merged first (audit 0)
- [x] Batch A: migration `20261228090000`, pgTAP 0098 (234), engine, review RPCs
- [x] Batch B: owner Settings, copy, preview, review inbox, dashboard, chips, CSV, print
- [x] Batch C local: check, Vitest 4,952, pgTAP 101 files / 5,144, cold webpack build, Playwright 30/30, axe + keyboard, independent security review (five P2 fixed)
- [x] Push + draft PR #370, exact-head CI green
- [x] Hosted DEV (owner-authorized 2026-12-27): backup, isolated rehearsal, apply (ledger 107 to 108), real pg_cron acceptance, disable/unschedule (global off, job unregistered, all switches off)
- [ ] Docs commit, exact-head CI, mark PR #370 ready, merge to development (never main), post-merge smoke, #366 stays OPEN for Phase 4

## Current State & Next Step

Hosted DEV gate complete and deactivated (see HANDOFF.md, Hosted DEV gate). Next: commit the docs with explicit paths, push, wait for exact-head CI, mark PR #370 ready, merge into `development` with a merge commit, verify the development deployment, then comment on #366 (keep it OPEN). Untracked harness `tests/hosted-p3/` must never be committed. Local test stack: `.tmp/p3-db` (ports 58440-58449).

---

# V2.0.14 Phase 2 — Kiosk Attendance Management — HOSTED DEV ACCEPTED, MERGING TO DEVELOPMENT

Plan approved by owner 2026-12-21 (decisions D-1..D-4 in docs/features/v2-0-14-kiosk-attendance/DECISIONS.md once written). Branch `feature/v2-0-14-p2-attendance-management`, worktree `.tmp/v2-0-14-p2`, issue #366 stays OPEN (Phases 3-4 remain). Phase 1 merged earlier. No hosted/Production change is authorized yet.

- [x] Batch A: migration 20261221090000 (guarded read/write functions, atomic PIN reservation), pgTAP 0097 (83 ok), limiter fix, domain module + tests
- [x] Batch B: management workspace UI (Dashboard, Calendar, Timeline, Attendance, Bulk, Settings), tsc/eslint/prettier clean, kiosk Vitest 175/175
- [x] Batch C local validation (check, Vitest, clean pgTAP replay, build, Playwright 27/27)
- [x] Docs reconciled; PR #368 pushed, exact-head CI green
- [x] Hosted DEV: backup, isolated rehearsal, migration applied (ledger 107), Preview secret, 21-check acceptance PASS
- [ ] Final head CI green, PR ready, merge to development (never main), post-merge smoke, #366 checkboxes

## Current State & Next Step

Everything hosted is done; DEV 107, PROD 105. Remaining: push this docs commit, wait for CI on the exact head, `gh pr ready 368`, merge into development, verify the development deployment, tick Phase 1 and Phase 2 on issue #366 (keep it open). Evidence folder: `%LOCALAPPDATA%\TheLineup-DEV-Backups\V2-0-14-P2-20261221`. Untracked harness `tests/hosted-p2/` must not be committed.

---

# V2.0.13 Final Gate 3 — hosted DEV migration + real authenticated acceptance — PASSED (3A PASS, 3B PASS with documented gaps), draft PR #363

Detail: `docs/features/v2-0-13-tasks-chores/HANDOFF.md` ("Final Gate 3"). Hosted DEV is now at ledger 104 (four V2.0.13 migrations applied 2026-11-21). Evidence outside the repo: `%LOCALAPPDATA%\TheLineup-DEV-Backups\V2-0-13-G3-20261121\`.

- [x] 3A backup verified, four migrations applied one at a time, data preserved, structure == rehearsal
- [x] 3B real sessions (Owner/Manager/Server1/Server2): Tasks + Checklists, 3+1 independent boards, closure/reset/corrections, History, security denials, phone/tablet/desktop
- [x] G3- fixtures archived; original 69 tasks unchanged
- [ ] Not verified live: F-1/rollover time boundary, same-org cross-location, second-org login, Safari/screen reader
- [ ] Owner decisions: PR ready-for-review, merge to development, Production release (none authorized)

## Current State & Next Step

Nothing is pending in code. Next is the owner decision on ready-for-review and merge; hosted DEV already has the schema, so a development deploy is now compatible.

---

# V2.0.13 Final Gate 2 — DEV backup + isolated four-migration rehearsal — PASSED (hosted DEV unchanged), draft PR #363

Detail and the Gate 3 runbook: `docs/features/v2-0-13-tasks-chores/HANDOFF.md` ("Final Gate 2"). Evidence outside the repo in `%LOCALAPPDATA%\TheLineup-DEV-Backups\V2-0-13-G2-20261121\`.

- [x] Backup verified (6 components, DPAPI, source stable), restore parity (126 tables, catalog digests) PASS
- [x] Four migrations applied to the isolated copy (ledger 100 -> 104), no data loss, tasks +3 additive columns
- [x] pgTAP 0092/0093/0094/0088 pass; 31/31 concurrency + real-identity authz probes; 10/10 recovery scenarios
- [x] Hosted DEV re-read: identical to baseline, ledger 100; Production untouched; nothing committed or pushed in Gate 2
- [ ] Owner approval for Gate 3 (hosted DEV apply per runbook), then real acceptance, ready-for-review, merge

## Current State & Next Step

Rehearsal complete; awaiting owner decision. First hosted step is the runbook in HANDOFF.md (fresh backup, then `db push --linked`).

---

# V2.0.13 Final Gate 1.1 — F-1 boundary-tick fix + Tasks-load sweep — IMPLEMENTED (local), draft PR #363

Detail: `docs/features/v2-0-13-tasks-chores/HANDOFF.md` ("Final Gate 1.1"). Batch C migration amended in place (still local-only; hosted DEV ledger 100 re-verified read-only).

- [x] F-1: `chore_cell_set` refuses ticks/unticks on a stale auto-reset daily/weekly run (`private.chore_run_period_ended`, location-local period, shared with the sweep); demo engine + controller mirror; pgTAP 0094 173 assertions (mutation-checked), real-JWT 14, unit tests.
- [x] Tasks-load sweep: `getTasksSnapshot` calls `chore_cycles_sweep` (verified location, best-effort, idempotent); no external scheduler.
- [x] D-13 read-only: PR preview → DEV ref `opmujepkemwcdxxorhfd` (unmigrated); production → PROD ref; migrate DEV before any development deploy/merge.
- [x] Gates: full pgTAP 97 files / 4,243; real-JWT 48 (Tasks suites); Vitest 4,880; focused Playwright 74 passed / 4 skipped by design; `npm run check` clean.
- [ ] Exact-head CI on the pushed head; separate approvals still required for DEV backup, isolated rehearsal, hosted apply, authenticated acceptance, ready-for-review, merge. Production untouched.

## Current State & Next Step

Final Gate 1.1 is committed on `feature/v2-013-tasks-chores`. Next: owner decides the remaining approvals; the first hosted step is a DEV backup + isolated restore rehearsal of the four migrations (not authorized yet).

---

# V2.0.13 Batch C — run closure, recurrence, immutable snapshots, unified History — IMPLEMENTED (local), draft PR #363

Plan, rules, evidence, limitations and hosted prerequisites: `docs/features/v2-0-13-tasks-chores/HANDOFF.md` ("# Batch C"). Same branch/worktree; migration `20261122090000_chore_wheel_v2_013_batch_c.sql` (local only).

- [x] C1 closure + recurrence: locked exactly-once close, automatic/manual reset, cancel, start, daily/weekly sweep (location time zone), zero-required guard; pgTAP `0094` (144) + real-JWT race tests.
- [x] C2 immutable snapshots (5 tables, freeze triggers), append-only corrections, system actor; demo twin engine parity.
- [x] C3 unified History (All / Tasks / Chore Wheel, Month → Completed / Not completed, filters, saved-run dialog, task actions reused from All Tasks).
- [x] C4 validation: full pgTAP 97 files / 4,214; real-JWT 42 (Batch C 8); Vitest 360 files / 4,874; Playwright 104 passed (4 skipped by design) on three viewports; `npm run check` + build clean.
- [ ] Exact-head CI on the pushed head, owner review of PR #363, hosted-DEV rehearsal/apply of FOUR migrations (NOT authorized). No merge to `development`/`main`, Production untouched, no scheduler beyond the on-demand sweep, `per_shift` unavailable.

## Current State & Next Step

Batch C is committed on `feature/v2-013-tasks-chores` and pushed to draft PR #363. Next: exact-head CI, owner decisions (sweep vs background job, per-shift, corrections switch, reopen-before-edit), then — only when authorized — the hosted-DEV backup/rehearsal/apply of the four pending migrations and real-mode acceptance.

---

# V2.0.13 Batch B — Chore Wheel, customizable boards, Tasks-local settings — IMPLEMENTED (local), draft PR #363

Plan, rules, evidence, rollback and the **Batch C seam**: `docs/features/v2-0-13-tasks-chores/HANDOFF.md` ("# Batch B", "# Batch C seam"). Same branch/worktree as Batch A below; migration `20261121090000_chore_wheel_v2_013_batch_b.sql` (local only).

- [x] B0 Batch A review gate: CI failure = clock-dependent Tips test `0066` (baseline, fixed narrowly in `57e7560`); `LayoutProps` = missing generated route types only; no Batch A blocker.
- [x] B1 database: 8 tables (template / cycle / columns / assignments / rows / selected columns / completions / audit), 11 RPCs, RLS select-only, authorize-before-validate; pgTAP `0093` (129) + sweep re-pin (137 functions, 41 management RPCs); generated types.
- [x] B2 domain: types, pure rules (all / selected / any-one counting, cell states, tick authority mirror), command schema, demo twin engine + demo seed.
- [x] B3 application: loader (paged, open cycle), actions (verified-location guard), controller (revert-on-error ticks, in-flight guard, demo stale-state guard), Chore Wheel (matrix + phone list), Manage sections (Boards, People / Columns, Chores / Rows, Completion Rules, Access).
- [x] B4 validation: full pgTAP 96 files / 4,070 on a clean replay; real-JWT 10/10 (+ Batch A 24); Vitest 358 files / 4,854; Playwright 13 + 51 existing on three viewports against a production build; `npm run check` + build clean.
- [ ] Exact-head CI on the pushed Batch B head, owner review of PR #363, rehearsed hosted-DEV apply of the three migrations (NOT authorized), Batch C (NOT started). No merge to `development`/`main`, Production untouched.

## Current State & Next Step

Batch B is committed on `feature/v2-013-tasks-chores`. Next: exact-head CI, owner review, then (when authorized) the hosted-DEV migration rehearsal; Batch C only after that.

---

# V2.0.13 Batch A — Existing Tasks, Checklists, CRUD, Status — IMPLEMENTED (local), draft PR for review

Plan, rules, evidence, rollback and Batch B seam: `docs/features/v2-0-13-tasks-chores/HANDOFF.md`.
Branch `feature/v2-013-tasks-chores`, worktree `.tmp/v2-013-tasks-chores`, base `development` `5aa3a81f`.

- [x] A1 focused Tasks audit (components, RPCs, RLS seams, tests, demo engine twin).
- [x] A2 migrations (`20261120090000`, `20261120090100`): steps table, archive, conflict tokens, status transitions, `task_delete`, `task_checklist_step_set`; pgTAP 0092 (64) + 0088 re-pin.
- [x] A2 app: All Tasks, Checklists, checklist editor/panel, reassign and delete dialogs, status control, demo-engine parity.
- [x] A3 validation: full pgTAP, real-JWT local suites (24), full Vitest, Playwright 51/51 on three viewports against a production build, screenshots inspected.
- [ ] Owner review of the draft PR; hosted-DEV rehearsal/apply of the two migrations (NOT authorized); exact-head CI.
- [ ] Batch B (Chore Wheel + Task Settings) and Batch C (cycles, History) — NOT started. No merge to `development`/`main`, no Production.

## Current State & Next Step

All Batch A work is committed on the feature branch. Next: owner review, then (when authorized) the hosted-DEV migration rehearsal, then Batch B per the handoff.

---

# Release Group 2 — Phase C integrated acceptance — PASSED on DEV; Production NOT released

Evidence: `docs/features/v2-0-9-daily-dashboard/PHASE_C.md`. Release record: `docs/releases/group-2-release-readiness.md`.
PR #359 merged to `development` as `b3cedd8c` (head `c91b2a9`). `main` is still `27b8988`; Production untouched; hosted DEV ledger still 100.

- [x] PR #359 merged (merge commit).
- [x] Phase C: Tips save/update/recalculate/void/history + Dashboard attendance/payroll/tips/low stock, manager vs staff, branch and organization boundaries, disabled modules, quick actions, deep links, Back/Forward, reload, phone viewport.
- [x] Group 2 readiness recorded (migration 99 then 100, then the application).
- [ ] Owner final release authorization (Production migrations + deploy + merge to `main`): NOT given.

## Current State & Next Step

Phase C docs and the Phase C spec/fixture are committed on `chore/group2-phase-c`. Next (owner): decide the consolidated Production release. Not started: Production migrations, Production deploy, merge to `main`, Release Group 3.

---

# Release Group 2 — V2.0.9 Daily Operations Dashboard — MERGED to development (PR #359, b3cedd8c)

Plan, KPI definitions, authorization, limits and evidence: `docs/features/v2-0-9-daily-dashboard/HANDOFF.md`.
Branch `feature/v2-009-daily-dashboard`, worktree `.tmp/v2-009-daily-dashboard`, baseline `94f05eb9` (development after PR #358).

- [x] B1 data and authority: read model, four KPI readers, batched payroll balances, per-module authority, one module-verdict read.
- [x] B2 UI and navigation: Dashboard tab, four cards, role-based shortcuts, deep links, responsive layout.
- [x] B3 integration: wired into the shell (real + demo), focused Vitest, demo Playwright 9/9 on three viewports, tsc/lint/prettier/webpack build.
- [x] V2.0.8 handoff/STATUS baseline correction (DEV head was `20261116180009`; migrations 99 + 100; ledger 100).
- [ ] Exact-head CI green, one independent review, owner merge (NOT authorized). Production/main untouched. Phase C (integrated acceptance) NOT started.

## Current State & Next Step

All work is committed on the feature branch. Next: exact-head CI, one focused independent review.

---

# Release Group 2 — V2.0.8 Editable Tips Management — PR OPEN FOR REVIEW

Plan, invariants, evidence, migration decision and owner decisions: `docs/features/v2-0-8-editable-tips/HANDOFF.md`.
Branch `feature/v2-008-editable-tips`, worktree `.tmp/v2-008-editable-tips`, baseline `27b8988` (== Production main == development after the fast-forward sync).

- [x] Preflight, baseline sync, isolated worktree.
- [x] Migration `20261119120000_editable_tips.sql` (local only), pgTAP 0091 (93) + sweep re-pin; full pgTAP 94 files / 3,868.
- [x] Domain, actions, data, UI (editor, review, history, staff view, Letter print); Finalize UX removed.
- [x] Tests: Tips Vitest, real-JWT (28), real-mode Playwright 21/21, demo Playwright 52/52, PDF visually inspected (2 defects fixed).
- [ ] Exact-head CI green, one independent review, owner review/merge (NOT authorized). Hosted DEV apply NOT authorized. V2.0.9 NOT started.

## Current State & Next Step

All work is on the feature branch. Next: exact-head CI, one focused independent review, then owner decisions listed in the handoff.

---

# Release Group 1 — Batch C (V2.0.7) Combined Reporting Center — PR OPEN FOR REVIEW

Plan, decisions, permission model, evidence and deferrals: `docs/features/v2-0-5-6-7-reporting-foundation/HANDOFF.md`.
Branch `feature/v2-007-combined-reporting`, worktree `.tmp/v2-007-combined-reporting`, baseline `1729688` (PR #355 merge). Final head SHA and CI run ids: PR comment.

- [x] Preconditions: PR #354 and #355 merged (owner-authorized merge commit for #355).
- [x] C0.1 year in period labels; C0.2 print wording corrected; C0.3 Neon wired (explicit `external` mode only).
- [x] C1 authority + scoped readers + composer (integer cents/seconds, no recalculation).
- [x] C2 /reporting route, builder, document (cover, summary, register, statements, attendance, ledger), CSV, print gating.
- [x] C3 real-RLS suite (28), Chromium PDF + visual inspection, independent review (10 findings fixed), full local gate.
- [ ] Exact-head CI green, owner review and merge (not authorized yet). V2.0.8 NOT started.

## Current State & Next Step

All work committed on the feature branch. Next: owner review of the PR; merge needs separate approval.

---

# Release Group 1 — Batch A (V2.0.5) Monks Neon timezone — MERGED TO DEVELOPMENT

Full plan, root cause, evidence and recovery: `docs/features/v2-0-5-6-7-reporting-foundation/HANDOFF.md` (single source of truth).
Branch `fix/v2-005-monks-neon-timezone`, base `39ed0d4` (origin/development). Worktree `.tmp/v2-005-monks-neon-timezone`.
Merged via PR #354 at merge commit `fbf44a1a2cc5158bf372e43967562b88a70bd68f`.

- [x] Stage 0 baseline (development 39ed0d4, V2.0.4 merged via #348).
- [x] Root cause: Neon clock columns are `timestamp without time zone` (local wall time); driver parsed in process TZ → 4:59 AM on UTC servers.
- [x] Fix at Neon data boundary (`::text` + `neonWallTimeToInstantIso`, America/Chicago); contract unchanged; internal provider untouched.
- [x] Tests: 13 new + existing, pass under TZ=UTC / America/Chicago / Asia/Tokyo; live read-only probe OK; typecheck/lint/prettier clean.
- [x] Open PR #354 to `development`; exact-head CI passed; independent review PASS; owner-authorized merge commit `fbf44a1a2cc5158bf372e43967562b88a70bd68f`.
- [x] Batch B (V2.0.6) baseline established at `fbf44a1`.

---

# Release Group 1 — Batch B (V2.0.6) Monthly Attendance Reports & Dynamic Branding — PR #355 CORRECTED, AWAITING CI + MERGE DECISION

Full plan, review findings, decisions and recovery: `docs/features/v2-0-5-6-7-reporting-foundation/HANDOFF.md`.
Branch `feature/v2-006-monthly-attendance-reports` (PR #355 → `development`), base `fbf44a1`. Worktree `.tmp/v2-006-monthly-attendance-reports`.
Reviewed head `c5cd729`; corrections are in the commit that follows it on the same branch.

- [x] B0–B6 implemented by Antigravity (filters, unified contract, print dialog, dynamic branding, safeguards, tests).
- [x] Review corrections: Prettier on HANDOFF.md; Monks address (Webster, TX 77598); integer-second aggregation with no gross-hours fallback; voided excluded; "Page X of Y" removed; truncated reports cannot be printed; no caller-supplied logo markup; `profileIds` bounded; clearer empty-multi-select copy.
- [x] Targeted tests (68 files / 823 tests), tsc, eslint, and a real Chromium Letter PDF check passed locally.
- [ ] Exact-head GitHub CI green on the corrected head (see PR #355 comment for the run id).
- [ ] Independent review result and owner approval, then merge commit into `development`.

## Current State & Next Step

Corrections committed and pushed to PR #355. Next: confirm exact-head CI, then owner merge decision.
Do not start V2.0.7 (`feature/v2-007-combined-reporting`, Combined Attendance & Payroll Reporting) until PR #355 is merged into `development`.

---

# Security Upgrade: Next.js & eslint-config-next 16.4.6 — MERGING TO DEVELOPMENT

Full plan, decisions and recovery: `docs/features/security-nextjs-16-4-6-upgrade/HANDOFF.md` (single source of truth).
Branch `security/nextjs-16-4-6-upgrade`, base `2e742f5` (origin/development). Isolated worktree `.tmp/security-nextjs-upgrade`.

- [x] Create dedicated security branch `security/nextjs-16-4-6-upgrade` and worktree `.tmp/security-nextjs-upgrade` from `origin/development`.
- [x] Review official security advisory; bump `next` and `eslint-config-next` from 16.4.3 to 16.4.6 in `package.json`.
- [x] Update dependency lockfile via `npm install`; verify only 48 lines changed in `package-lock.json` and zero unrelated packages were modified.
- [x] Run focused validation cycle: `npm run check` (Prettier, ESLint 0 warnings, TypeScript clean), `npm test` (320 files, 4,322 passed, 7 skipped), `npm run build` (Turbopack production build, 16/16 routes static generation), `node scripts/check-nonprod-env.mjs --scan .next` PASS, `node scripts/check-tracked-local-paths.mjs` PASS.
- [x] E2E smoke verification: `tests/e2e/default-landing.spec.ts` 11/11 passed (no security advisory halts).
- [x] Commit changes (`851d95c`), push to `origin/security/nextjs-16-4-6-upgrade`, open PR #350 targeting `development` (`https://github.com/KrapaGoutam/The-Lineup/pull/350`).
- [x] Merge latest `origin/development` (containing merged PR #349 `ef5959d`) into security branch and resolve shared task documentation cleanly.
- [ ] Await CI on security PR #350 head; merge PR #350 into `development`.
- [ ] Open consolidated release PR: `development` -> `main`.

## Current State & Next Step

PR #349 merged into `development` (`ef5959d`). Latest `development` merged into PR #350.
Next: verify PR #350 exact-head CI, merge PR #350 into `development`, and open consolidated release PR.

---

# V2.0.4 Combined-Only Workspace & 7-Day Retention — MERGED TO DEVELOPMENT

Full plan, decisions and recovery: `docs/features/v2-0-4-combined-table-allocation/HANDOFF.md` (single source of truth).
Branch `fix/v2-0-4-floor-data-parity-aisle` (PR #349), base `2e742f5` (origin/development). Merged into `development` at `ef5959d`.

- [x] Batch A: Combined-only workspace navigation (removed outer 6-view tablist `Combined | Grid | Floor | Picker | Servers | Dashboard`; renders Combined directly on mount without flashing; preserved internal views for test harnesses/modularity via optional `initialView`; decoupled view tabs with `sr-only` support for headless/test harnesses).
- [x] Batch B: 7-day operational history window (domain `allocation-history-window.ts` [today - 6 days, today]; server-side enforcement in `getAllocationContextForDateAction`; compact date navigation & "Back to today" in Combined `ToolsMenu`; read-only visual status badge on historical dates).
- [x] Batch C: Database retention audit & safe forward-only migration `20261117140000_table_allocation_7day_retention.sql` (`private.cleanup_stale_table_allocation_records` cleans disposable child rows `section_assignments`, `table_rotation_entries`, `rotation_rounds`, `rotation_members` for closed sessions older than 7 days; preserves `service_sessions` and `seatings`; pgTAP test `0090` 10/10 assertions pass).
- [x] Rigorous verification: full Vitest suite (321 files, 4,340 passed, 7 skipped), allocation suite (26 files, 427 passed), Playwright E2E suites (Combined 7/7, Cross-view extras 3/3, Allocation open-editing 3/3, Multi-view 1/1, Dashboard 25/25, Default landing 11/11), `npm run check` (Prettier clean, ESLint 0 warnings, TypeScript clean).
- [x] Documented in `HANDOFF.md` and updated Playwright test suites.
- [x] Review diff, commit with `fix(allocation): reconcile e2e test helpers and decoupled views for combined-only workspace` and `fix(allocation): ensure table-rotation-multi-view goToAllocation lands on Grid`, push to `origin/fix/v2-0-4-floor-data-parity-aisle` for PR #349.
- [x] Exact-head CI on PR #349 (commit `e34d301`) 100% green: `application` pass (5m56s), `browser-smoke` pass (14m5s), `migrations-and-policies` pass (3m37s), `Vercel` pass, `Vercel Preview Comments` pass.
- [x] PR #349 merged into `development` at merge commit `ef5959d`.

---

# V2.0.3 cross-organization kiosk access — IN PROGRESS

- [x] Read the request, project instructions, V2.0.2 handoff, and relevant auth/kiosk code.
- [x] Verify remote development SHA and create an isolated feature branch/worktree.
- [x] Record the data, authorization, UI, risk, and test contract in the feature handoff.
- [x] Implement canonical kiosk PIN resolution and focused security tests (26 kiosk action tests pass).
- [x] Run focused tests, repository checks, and production build: kiosk action 26/26, kiosk lifecycle 26/26, full Vitest 4,273 pass/7 skipped, `npm run check` pass, and webpack build pass. `git diff --check` pass. Turbopack cannot resolve the worktree's external dependency junction; exact-head CI will test the standard build.
- [x] Complete final diff review of source, tests, tenant binding, identity checks, and scope; no unrelated tracked changes found.
- [x] Complete independent security review; separate read-only Codex reviewer found a failed-enrollment rollback lockout, corrected with focused tests (54/54), then returned PASS on the corrected source and tests.
- [ ] Commit and push feature candidate; obtain exact-head CI; merge reviewed PR to development.
- [ ] Complete authorized DEV acceptance; prepare combined development-to-main release PR.
- [ ] Stop before Production merge pending explicit owner approval.

Branch: `feature/v2-0-3-cross-org-kiosk-access`; base: `7880756456139effd7c6443b6fe0093135550fc9`; worktree: `.tmp/v2-0-3-worktree`. Recovery: `docs/features/v2-0-3-cross-org-kiosk-access/HANDOFF.md`. Preserve unrelated worktrees and untracked files.

---

# V2.0.2 attendance configuration — IN PROGRESS

- [x] Read approved brief, project state, architecture, attendance and location code.
- [x] Fetch refs once; verify ancestry; obtain approval and fast-forward development exactly from 17d9eb7 to dc2cc8f.
- [x] Create isolated feature worktree/branch from synchronized development.
- [x] Record feature contract, data/authorization/UI states, risks, and tests.
- [x] Batch A: database Internal default and focused provisioning/security tests (3 pgTAP files, 154 assertions pass in isolated local stack).
- [x] Batch B: branch Attendance settings and targeted action/component tests (6 Vitest files, 94 tests pass).
- [x] Batch C: source, kiosk, financial and tenant checks (5 additional pgTAP files, 472 assertions pass); full Vitest (4,258 passed, 7 skipped), build, check and focused Playwright (3/3) pass.
- [x] Commit and push reviewed candidate `39ce8a8`; open feature PR #345 into `development`.
- [x] Exact-head CI on `de3bfa14747c308a8fa64d15e9143c182c70c462`: application, browser-smoke, migrations-and-policies, and Vercel pass.
- [x] Reproduce the offset-validator defect in code and correct it without changing the RPC or timestamp value; focused action and component tests pass (14/14), targeted lint and typecheck pass.
- [x] Targeted Prettier, lint, typecheck and `git diff --check` pass.
- [ ] Commit and push the correction to PR #345, and await new exact-head CI.
- [ ] Verify permitted browser path and obtain renewed explicit owner approval before merging PR #345 into development.
- [ ] After approved merge: DEV migration gates, audited existing-branch configuration and acceptance, release PR.
- [ ] After separate approvals: Production release, configuration and smoke.

Worktree: .tmp/v2-0-2-attendance-configuration; branch feature/v2-0-2-attendance-configuration; base dc2cc8f5f1fddbe0d52b6f0a75534f0e8fa9bd62. Unrelated files in the main worktree are untouched. Recovery: docs/features/v2-0-2-attendance-configuration/HANDOFF.md.

---

# V2-009 B3 — Targeted Security Amendments F-1 Through F-5 (Active)

- [x] **F-5: Person-Specific Password Derivation:**
  - Exported `createPersonAuthPassword(profileId: string, passcode: string)` in `src/lib/passcode-security.ts`.
  - Derives `authpw:person:${profileId}:${passcode}` with `APP_PIN_PEPPER`, guaranteeing distinct Auth passwords even when two users share the same 4-digit PIN.
  - Updated `scripts/bootstrap-owner.mjs`, `src/app/api/auth/register/route.ts`, `src/features/auth/data/passcode-verify.ts`, and `src/features/auth/data/passcode-rotation.ts`.
  - Regression verified: `src/features/auth/data/passcode-verify.test.ts` (8/8) and `tests/local/v2-009-b3-personal-pin.local.test.ts` (7/7).

- [x] **F-2: Fail-Closed Auth Identity Binding:**
  - Implemented `isIdentityBound(data, expectedProfileId)` in `src/features/auth/data/passcode-verify.ts`.
  - Checks `user.id === expectedProfileId` across all sign-in attempts. If mismatched, immediately calls `authClient.auth.signOut()` and returns `ok: false, verifiedVia: null`.
  - Enforced in `/api/auth/passcode/route.ts`, `/api/auth/passcode/change/route.ts`, and `kioskAuthenticatePinAction`.
  - Tests verified: `src/features/auth/data/passcode-verify.test.ts`, `src/app/api/auth/passcode/route.test.ts` (3/3), `src/features/kiosk/actions/kiosk-clock-actions.test.ts` (14/14), `tests/local/v2-009-b3-personal-pin.local.test.ts` (7/7).

- [x] **F-1: Locator Rollback Failure Recovery & Concurrency:**
  - In `src/features/auth/data/passcode-rotation.ts`, tracks updated credentials and verifies each compensating revert result.
  - If any locator revert fails, returns `severity: "locked_out"`. Only returns `recoverable` when consistent rollback is verified.
  - Uses optimistic row matching on `.eq("id", id).eq("locator", expectedLocator)` to prevent clobbering concurrent rotations.
  - Tests verified: `src/features/auth/data/passcode-rotation.test.ts` (10/10).

- [x] **F-3: Ambiguous Auth Update Reconciliation:**
  - In `src/features/auth/data/passcode-rotation.ts`, probes the new password using an isolated client upon GoTrue password update errors.
  - If probe confirms password applied, reconciles successfully `{ ok: true }`. If confirmed unapplied, safely reverts locators and returns `recoverable`. If indeterminate, returns `locked_out` without blind locator reverts.
  - Tests verified: `src/features/auth/data/passcode-rotation.test.ts`.

- [x] **Follow-up: Random Reset PIN Collision Retry:**
  - In `src/app/api/auth/passcode/reset/route.ts`, retries random passcode generation up to 3 times on recoverable locator collisions.
  - Tests verified: `src/app/api/auth/passcode/reset/route.test.ts` (3/3).

- [x] **F-4: Documentation & Deployment Contract:**
  - Updated `docs/v2.0/features/009-final-gate-release/B3_LOCAL_HANDOFF.md` with:
    - Forward-only authentication transition details and why database rollback cannot undo GoTrue password updates.
    - Database rollback boundary and deployment ordering (Ledger 96 migration first, then application code).
    - Failure recovery, optimistic concurrency, and legacy transition.
    - Explicit notice that local ledger 96 was applied locally, while Hosted DEV state remains unverified (not contacted).

## Current State & Next Step

All targeted security amendments (F-1 through F-5) are implemented and verified green locally.
Next step: run quality gates (`npm run check`, `git diff --check`), create local commit, and deliver report for targeted independent re-review.

---

# V2-009 F-5 final PR gate — BLOCKED (2026-11-13)

- [x] Recovered clean `fix/v2-009-f5-multi-org-deactivation` at `e1c8fd968966c44607d13ff99ea1ef3d50ad680f`; base `5b32b75c5574a6914b1246e3ec841e6d9005f7e5`; cumulative source `110ae9c7676efa48165b9e72988c5430c9d60be6` untouched.
- [x] Verified local restaurant database ledger 92 and reproduced authenticated Organization Owner membership DELETE/INSERT lifecycle bypass in one rolled-back synthetic transaction; target regained `private.has_org_role`, credential was cascaded away, and no lifecycle audit was written. Unauthorized nonmember INSERT denied. See F-5 HANDOFF.
- [x] Corrected confirmed UTF-8 mojibake in this task file, F-5 HANDOFF, and F-5 isolation checkpoint; no code, SQL, types or tests changed.
- [ ] Owner lifecycle decision and separate authorization for a narrow remediation. F-5 PR description, push and PR creation remain withheld until the security gate is resolved.

## Current State & Next Step

The independent review approval predates the confirmed membership lifecycle bypass. Keep the reviewed implementation intact. Next action: owner decides whether to authorize a narrow membership INSERT/DELETE security change or explicitly narrows the F-5 contract; then implement and reverify that changed boundary before PR preparation. No hosted rollout or remote operation is authorized.

---

# THE LINEUP V2.0 — V2-008 MIGRATION & COMPATIBILITY (Batch C Hosted DEV rollout + PR)

## Batch C — controlled Hosted DEV rollout (2026-11-13, D-7A/D-7B/G-1 granted)

- [x] Recover state: HEAD `46fe3d97`, clean, no upstream, `development` `790fd2db` / `main` `5e5b7747` unchanged, no remote V2-008 branch or PR; checksums of 89/90/91 verified.
- [x] Fresh DPAPI-encrypted Hosted DEV backup (`dev-20261113T040959Z`), 121 tables, restore-validated (0 digest mismatches, 198 policies equal).
- [x] Real-data rehearsal on the restored copy as role `postgres` (ledger 88 → 91): 354/354 pgTAP, all 91 tables unchanged. Harness trap recorded (`supabase_admin` apply breaks ownership).
- [x] Hosted DEV apply of exactly migrations 89–91 via `supabase db push` (dry run listed exactly three): **ledger 88 → 91**, 04:13:21Z.
- [x] Postflight: function/schema fingerprints `ledger91`, all 91 tables identical, guard rows identical, PostgREST sees both new RPCs.
- [x] Rollback-only Hosted probes: 0078 105/105 (F-1+D7), 0079 69/69 (U-1), 0080 105/105 (E-1); nothing persisted.
- [x] `database.yml` and GitHub `production` environment inspected read-only: NO required reviewers (owner action before any Production release).
- [x] Receipt: `docs/v2.0/features/008-migration-compatibility/batch-c/BATCH_C_ROLLOUT_RECEIPT.md`.
- [ ] Push branch (explicit refspec), ONE PR to `development`, exact-head CI + Preview evidence, merge-readiness report. **No merge.**
- [ ] Owner: merge decision; D-7C backfill approval package (separate); production-environment reviewers.

## Current State & Next Step

Hosted DEV is at ledger 91 with enforcement staged and Finance OFF. Next exact action after the PR is green: owner decides whether to merge the security migrations and planning tooling into `development` (actual backfills stay outstanding), or prepares the separate D-7C approval package. Do not start V2-009 or any backfill.

---

# (previous) V2-008 MIGRATION & COMPATIBILITY (Batch B1 + Security Gate S1)

Issue [#256](https://github.com/KrapaGoutam/The-Lineup/issues/256) · parent #248 · branch `feature/v2-008-migration-compatibility` (base `development` `790fd2db560c41cb27affe98a70faeb7bd3f07cd`; Batch A checkpoint `874091eb`). Local commits only: not pushed, no PR, upstream deliberately unset.

Previous feature **V2-007 is COMPLETE** (PR #324 → `790fd2db`, #255 closed); its evidence lives under `docs/v2.0/features/007-clock-kiosk/`.

## Batch A — read-only discovery (done, `874091eb`)

- [x] A0–A6: inventory, mapping, role plan, dependencies, D7 plan, decision register, handoff. See [HANDOFF.md](../docs/v2.0/features/008-migration-compatibility/HANDOFF.md).

## Batch B1 — D7 location-scoped Kiosks + F-1 hardening (owner-authorized, LOCAL ONLY)

- [x] B1.0 Recovery: worktree/branch/HEAD `874091eb`, clean tree, no upstream, `development` unchanged.
- [x] B1-A Authorization matrix (13 actor classes) and session-check mechanism: repo-standard `*_live_session` pattern adopted.
- [x] Proof of defect: predicate section of pgTAP `0078` vs the unfixed 88-migration DB → exactly the 11 F-1 assertions fail.
- [x] B1-B Migration `20261112200000_kiosk_manager_authority_hardening.sql` (live-session gate + org-membership join + listing RPC); local ledger 88 → 89.
- [x] pgTAP `0078` 105/105, `0077` 57/57, full suite 81 files / 3294 PASS.
- [x] Real GoTrue suite `tests/local/kiosk-authority.local.test.ts` 7/7 (+ negative control: 4/7 fail on the old predicate).
- [x] B1-C Action + data + domain + hook + `KioskManagementPage` + Settings Kiosks card; focused Vitest 430/430.
- [x] Browser (real cookies, local stack) 6/6 × desktop, WebKit tablet, mobile; demo specs `kiosk` + `location-administration` 18/18.
- [x] `npm run check` (Prettier, ESLint 0 warnings, tsc) clean.
- [x] B1-E independent security review: non-blocking findings only; comment corrected; U-1 recorded (see HANDOFF §3).
- [x] Docs: HANDOFF, STATUS, D7 plan §8, decision register D-9 note, B2–B4 package, CURRENT_STATE entry.
- [x] One local B1 implementation commit.

Result: **V2-008 B1 PASSED — LOCAL IMPLEMENTATION COMPLETE, HOSTED DEV APPROVAL PENDING.**

## Security Gate S1 — U-1 fix, E-1 plan, D-2 packet (owner-authorized, LOCAL ONLY)

- [x] S1.0 Recovery: worktree/branch/HEAD `6457c1ae`, clean tree, no upstream; B1 migration checksum re-verified; local ledger 89.
- [x] S1-A U-1 analysis: unintended (no contract requires reactivation; re-pair creates a new row).
- [x] S1-B Regression first: pgTAP `0079` fails 21/69 on the unfixed schema; migration `20261112220000_kiosk_reassign_revoked_device_guard.sql`; local ledger 89 → 90; 69/69.
- [x] S1-C Real GoTrue `kiosk-revoked-device-lifecycle` 8/8 (+ negative control), browser stale-tab scenario 21/21, Vitest kiosk 136/136, clean 90-migration replay, full pgTAP 82 files / 3363 PASS.
- [x] S1-D E-1: reproduced with real RPCs (306-row matrix), classified, plan written — **not implemented** ([plan](../docs/v2.0/features/008-migration-compatibility/E1_RECIPES_INVENTORY_SECURITY_PLAN.md)).
- [x] S1-E D-2/2b/2c packet with measured equivalence evidence; B2 rule 8 corrected; completeness proof specified.
- [x] S1-F shared `session_id` review: no bypass; H-S1 tracked; minor UI findings decided.
- [x] Independent read-only review: no P0/P1; P3 notes recorded.
- [x] `npm run check` clean; diff and secret scan; one local S1 checkpoint commit.

Result: see the final line of the S1 chat report and [SECURITY_GATE_S1.md](../docs/v2.0/features/008-migration-compatibility/SECURITY_GATE_S1.md).

## Batch B continuation — E-1, B2 validator, B3 module planner, B4 Attendance planner (owner-authorized, LOCAL ONLY, one cumulative package)

Owner policies adopted by the prompt: D-10 Option A, D-2 ladder, D-2b conservative multi-role, D-2c conservative multi-location, B2–B4 local tooling only.

- [x] BB.0 Recovery: HEAD `eb8adf2176e9631873e6fed771d34d9d2f1fe119`, clean tree, no upstream; remote `development` re-verified by `git ls-remote` = `790fd2db` (unchanged); local ledger 90.
- [x] E-1 migration `20261113100000_e1_shared_catalog_authority.sql` (sha256 `9375ae54540f3c49d5f7d3a3a7ce845b30a54c7e6b0d180a4ef7ec3f8ad5a8ad`): predicate `private.catalog_can_manage_org`, `private.inventory_catalog_begin`, redefined `recipes_begin` / `recipes_can_write_image`, 12 catalog RPCs, `public.catalog_authorized`. Local ledger 90 → 91.
- [x] pgTAP `0080_e1_shared_catalog_authority` 103/103 (negative control on ledger 90: 78 fail); `0069`/`0070` re-derived; full suite after a clean 91-migration replay: 83 files, 3468 assertions PASS.
- [x] App layer: `RecipesActor.canManageCatalog`, `RecipeIndex.canManage`, `CatalogSnapshot.canManageCatalog`, Manage view + Recipes module read-only states; Vitest recipes 298 + bar-inventory 944 pass; real-DB local `inventory-recipes-location` 17/17, `module-enforcement` 15/15; browser `inventory-recipes-location` 8/8 × desktop, host-tablet, server-mobile.
- [x] B2 organization-atomic backfill validator (dry-run only) — `scripts/migration-compat/role-backfill.mjs`; pgTAP `0081` 18/18 pins the capability model
- [x] B3 module configuration planner (read-only)
- [x] B4 Attendance compatibility planner (read-only)
- [x] Planning kit: Vitest 124/124; real-DB `tests/local/migration-compat.local.test.ts` 6/6 (digest proves no write; GET/HEAD only)
- [x] Consolidated independent security/migration review: no P0/P1; 3 P2 + 8 P3 fixed or mitigated (HANDOFF)
- [x] Final evidence: full pgTAP 84 files / 3,488 PASS; local suites 38/38; browser 8/8 × 3; full Vitest 304 files / 4,167; `npm run check` exit 0
- [x] Docs (HANDOFF, STATUS, CURRENT_STATE, decision register, E-1 plan §13, B2–B4 package + kit)
- [x] One local commit (see `git log`)

## Current State & Next Step

- Resume from [V2-008 HANDOFF.md](../docs/v2.0/features/008-migration-compatibility/HANDOFF.md) (section 0 first). Hosted DEV is still ledger 88; the B1, U-1 and E-1 migrations are local only (local ledger 91).
- Batch B is **locally complete**: E-1 implemented, B2–B4 dry-run planners with no executor, independent review clean of P0/P1.
- Next exact action: **owner decisions, not engineering** — D-7 (Hosted DEV write authorization, per step; push B1 → U-1 → E-1 in order and run the real-JWT probes), then D-1/D-3/D-4/D-5/D-5b/D-6/D-8 for real manifests. A separately authorized executor (one transaction per organization) is the only missing piece.
- Do not: write to Hosted DEV / Production / Neon, apply local migrations anywhere hosted, execute any backfill, archive fixtures, activate enforcement or finance, change Attendance modes or module configs, push, open a PR, merge, or set an upstream on this branch.
- Hard invariants: Hosted DEV ledger 88 · finance OFF · enforcement STAGED · 0 Overall Owners · `main` `5e5b7747`.

## Batch C — migration rehearsal and Hosted DEV readiness (owner prompt 2026-11-13; LOCAL + read-only metadata)

- [x] C0 Recovery: worktree/branch/HEAD `f2798c6`, clean tree, no upstream, no remote branch/PR; live `ls-remote`: `development` `790fd2db`, `main` `5e5b7747`.
- [x] C1 Migration integrity: 3 checksums equal handoff values; 91 files, diff vs `origin/development` = 3 added; function/grant-only (statement inventory); Hosted DEV ledger 88 == first 88 local files.
- [x] C2 Read-only Hosted DEV preflight: 16 replaced functions identical (body/secdef/config/ACL/owner); 8 schema categories hash-identical; guard rows (enforcement staged, Finance off, 0 Overall roles).
- [x] C3 Staged 88→89→90→91 fingerprints in a rolled-back transaction (partial-rollout detector) + `expected-fingerprints.json`.
- [x] C4 Populated rehearsal `tests/local/v2-008-batch-c-migration-rehearsal.local.test.ts` 9/9 (0 of 91 tables changed; sessions kept; defects reproduced before; idempotent; upgrade == clean replay); pgTAP 0077–0080 pass on the populated DB.
- [x] C5 Rollout/recovery plan, read-only verifier `hosted_dev_readonly_check.mjs`, automatic-deployment review (`main` push only).
- [x] C6 One independent review: no P0/P1; R-1…R-4 handled.
- [x] C7 Track 1 / Track 2 split and D-7A/B/C + Git packet; HANDOFF, STATUS, CURRENT_STATE, decision register updated.
- [ ] D-7A owner decision → backup + real-data rehearsal → apply 89–91 → verify (NOT started: no approval).
- [ ] Remote Git (explicit refspec push, one PR to `development`) — not requested yet.

## Current State & Next Step

Batch C readiness is complete and committed locally only (no push). **Next exact action: owner answers [batch-c/D7_APPROVAL_PACKET.md](../docs/v2.0/features/008-migration-compatibility/batch-c/D7_APPROVAL_PACKET.md).** Do not write to Hosted DEV, push, open a PR or start D-7C before that.

# V2-009 F-5 isolation — BLOCKED on ban provenance (2026-11-13)

- [x] Recovered clean Stage B source `feature/v2-009-final-gate` at `110ae9c7676efa48165b9e72988c5430c9d60be6`; verified GitHub `development` and local `origin/development` both at `5b32b75c5574a6914b1246e3ec841e6d9005f7e5`.
- [x] Created `.tmp/v2-009-f5` on `fix/v2-009-f5-multi-org-deactivation` from that baseline; transferred only `member-deactivation.ts` and its test from `5f036ae`.
- [x] Reviewed caller authority and the exact Stage B diff. Added focused failing regressions for independent Auth bans: multi-organization reactivation clears a ban, and single-organization deactivation replaces its duration (8 pass, 2 fail).
- [x] Verified local Docker Postgres `supabase_db_restaurant-roster` has 91 migrations, latest `20261113100000`; no hosted target used.
- [x] `npm.cmd run check` passed (format, lint, typecheck); webpack production build passed. Default Turbopack build could not resolve Next through the worktree's external `node_modules` junction, matching the Stage B worktree limitation. The focused test remains red by design.
- [ ] Account-wide ban provenance/ownership decision: without it, reactivation cannot distinguish a ban placed by this organization's prior deactivation from an unrelated administrative or other-organization ban. Do not change the global Auth policy or add a migration without separate approval.
- [ ] Once the policy is approved, correct the focused regression, cover single-org and multi-org cases, run the focused local HTTP/auth gate, quality checks, review, and commit a clean candidate. Do not push or create a PR before V9-F5 approval.

Checkpoint: `docs/v2.0/features/009-final-gate-release/F5_ISOLATION_CHECKPOINT.md`. The cumulative Stage B branch remains unchanged; this isolated branch is intentionally uncommitted and not PR-ready while the security regression fails.

---

# V2-009 Stage B1 — approved contract and local investigation (2026-11-13)

- [x] Recovered the F-5 branch without resetting or discarding the three dirty files and checkpoint; source Stage B branch stayed clean at `110ae9c7676efa48165b9e72988c5430c9d60be6`.
- [x] Recorded owner decisions: personal PIN, all canonical role layers, separate organization/global ban authority, and B3 gateway/role alignment. No migration authorization.
- [x] Inspected current local schema and code for ban origin, authority, reason, timing, expiration and concurrent restrictions: no reliable provenance exists. Audit is written after the current operation; Auth metadata has no marker.
- [x] Added a focused partial-reactivation regression. F-5 unit result: 8 pass, 3 fail (independent ban overwritten, independent ban cleared, membership reactivated after credential failure).
- [x] Confirmed F-6 with two disposable local organizations and users using four-digit PINs: globally unique synthetic email and one Auth password break multi-org sign-in/rotation. All synthetic rows removed.
- [x] Designed a narrowly scoped transactional RPC migration, RLS/grants, legacy-ban handling, concurrency, tests and rollback in `F5_ISOLATION_CHECKPOINT.md`; **did not create or apply it**.
- [x] `npm.cmd run check` passed after the third test; the focused security test remains intentionally red. No new application code was implemented under the unapproved migration design.
- [ ] Owner: approve the exact F-5 forward migration and the loss of GoTrue-level session invalidation for organization deactivation, or require a broader account-wide restriction architecture. Until then the three red tests stay red; no F-5 PR candidate or commit.
- [ ] After approval: implement the one F-5 vertical slice, run focused pgTAP/HTTP/Auth and required quality gates, review and commit locally. Push/open PR only after separate V9-F5 delivery authorization.

## F-5 independent review (2026-11-13) — SAFE WITH SPECIFIC AMENDMENTS

- [x] Verified worktree `.tmp/v2-009-f5`, branch `fix/v2-009-f5-multi-org-deactivation`, HEAD `5b32b75c5574a6914b1246e3ec841e6d9005f7e5`, dirty files unchanged; source `110ae9c7…` clean.
- [x] Reviewed code, RLS/grants, session helpers and local catalog; wrote `F5_MIGRATION_CONTRACT.md` (amended design, migration spec, tests, owner Q1–Q4, Codex prompt). No SQL, app or test change.
- [ ] Owner: approve Q1–Q3, name Q4's owner, then separately authorize Codex to write migration `20261113110000_team_set_member_active.sql` + pgTAP `0083`.

## Current State & Next Step

Resume from `docs/v2.0/features/009-final-gate-release/F5_MIGRATION_CONTRACT.md`. Do not write SQL, edit the F-5 code/tests, push or touch hosted systems before owner approval. The three red tests stay red.

Next exact action (earlier B1 text): owner reviews the B1 migration decision in `docs/v2.0/features/009-final-gate-release/F5_ISOLATION_CHECKPOINT.md`. B2 may proceed independently in a separate worktree; B3 takes the confirmed F-6 and role-alignment requirements. No Hosted DEV, Production, Neon, migration 92, Finance, enforcement or GitHub release changes.

---

# V2-009 B1 F-5 — approved transactional implementation (2026-11-13)

- [x] Recovery: isolated worktree/branch and base HEAD `5b32b75c5574a6914b1246e3ec841e6d9005f7e5`; cumulative Stage B source `110ae9c7676efa48165b9e72988c5430c9d60be6` unchanged.
- [x] Local safety: Docker `supabase_db_restaurant-roster`, local volume and loopback port 54322, database `postgres`, no foreign servers, synthetic fixture state; baseline ledger 91, shelved executor absent.
- [x] Data, authorization, UI, risks and tests recorded in approved `F5_MIGRATION_CONTRACT.md` and latest owner brief; latest S2 omits `auth_restricted`.
- [x] Migration `20261113110000_team_set_member_active.sql`: strict session helper, narrow authenticated RPC, deterministic membership locks, atomic membership/credential/audit, direct active update denied; local ledger 92 only.
- [x] Team routes use the caller's authenticated client and RPC error mapping; account-wide Auth writes and best-effort audit removed; generated RPC type updated.
- [x] Focused F-5 pgTAP 51/51, local GoTrue/HTTP 4/4, two-connection concurrency 3/3, route/data Vitest 15/15.
- [x] S1 Payroll direct test: advisory function true under a stale active location row, protected manager predicate false and existing Payroll settings row hidden. Separate remediation review required; no confirmed protected write/read bypass.
- [x] Required quality: `npm run check` pass, `npm run test` 305 files/4,178 pass (7 skip), `next build --webpack` pass. Full pgTAP 85 files/3,539 assertions pass after correcting a legacy test-only direct-active fixture; focused 0010 54/54 pass.
- [x] Diff/security/scope reviewed; `git diff --check` pass. No hosted or remote mutation.
- [x] Created one coherent local commit with explicit F-5 paths; final SHA and clean worktree are recorded in the owner report.

## Current State & Next Step

F-5 is locally green and committed. The draft PR description is in `docs/v2.0/features/009-final-gate-release/HANDOFF.md`. Independent implementation review and owner approval are needed before pushing or creating a PR; Hosted DEV requires a separate exact-head preflight and migration authorization. No Hosted DEV, Production, Neon, shelved executor, Finance/enforcement activation, or B2/B3/B4 implementation.

---

# V2-009 B1 F-5 membership lifecycle correction — LOCAL COMPLETE (2026-11-14)

- [x] Recovered clean branch `fix/v2-009-f5-multi-org-deactivation` at `c16f2e33d5b74a63a4937dc0dd23c16c0316681d`; Stage B remained untouched.
- [x] Verified project-owned local Docker database, ledger 92, local volume, no foreign servers or synthetic F-5 users; no reset or hosted connection.
- [x] Mapped membership writes: service-role self-registration; Overall Owner organization provisioning; authenticated Team role edits; transactional Team deactivation/reactivation. No delivered permanent-removal or existing-user assignment UI.
- [x] Applied corrective migration `20261114054945_team_membership_lifecycle_boundary.sql` locally, ledger 92 → 93. Authenticated INSERT/DELETE revoked; `team_add_member` checks live session, scope and role hierarchy and audits atomically. Ordinary removal remains deactivation.
- [x] Local pgTAP `0084` 30/30, `0083` 51/51, related tests 112/112, one broader run 86 files/3,564 assertions; local Auth/PostgREST 5/5; focused Vitest 13/13; `npm run check` passed. Prior concurrency/build evidence reused for unchanged code.
- [x] Updated handoff, checkpoint and unpublished PR draft. No push, PR, merge or deployment.
- [x] Final changed-file/security review and `git diff --check`; corrective implementation commit `6e0b72313f32f26e972d478cb815aed150d1ef53` contains five scoped source/test files.

## Current State & Next Step

The corrected local database is ledger 93. The corrective commit is complete; this documentation handoff is the final local follow-up commit. A focused independent review follows; any remote delivery or Hosted DEV application requires separate owner authorization.

# V2-009 B2 local implementation — HALTED AT V9-X1 CONTRACT GATE (2026-11-14)

- [x] Reconfirmed remote `development` at `6570a1994b566a2f33ec7647f63ffe7c180801e0` and created isolated local branch `fix/v2-009-b2-rls-anon-hardening` in `.tmp/v2-009-b2-security`.
- [x] Recovered B2 investigation evidence: `private.can_operate_board` authorizes an Overall Assistant Manager at an active target location, while the current direct `public.floor_templates` SELECT policy returns no row for the same membership-free actor.
- [x] Owner resolved the V9-X1 stop condition with a narrowly scoped Overall direct-table SELECT policy following canonical board access. The historical halt below is retained as a checkpoint.
- [x] After that decision, added regression-first tests and two forward-only migrations, implemented F-1/F-2, and validated locally. See the resumed checklist below for final commits.

The new worktree remains local. No push, PR, merge, hosted migration, deployment, credential change, or `main` modification was performed. The F-5 history below is retained as a prior checkpoint.

## V2-009 B2 resumed under the owner V9-X1 amendment

- [x] Reverified the isolated branch at `6570a1994b566a2f33ec7647f63ffe7c180801e0` and the project-owned local ledger at 93/latest `20261114054945`.
- [x] Owner approved narrowly scoped Overall direct-table SELECT alignment through the canonical target-location helper; the earlier V9-X1 halt is resolved.
- [x] Added focused F-1 and F-2 tests and recorded old-schema failures: F-1 13/21 fail as expected; F-2 32/56 fail as expected before correcting two fixture count expectations.
- [x] Generated and applied F-1 forward migration `20261114162527`; effective-grant and compatibility pgTAP passed. Owner approved leaving platform-owned `supabase_admin` default ACLs for a separate owner-authorized operation; read-only detector added. F-1 is not fully hardened.
- [x] Generated and applied F-2 forward migration `20261114162724`; new RLS pgTAP 56/56 passed, with no Overall direct-write expansion.
- [x] Local Auth/PostgREST JWT checks 5/5 new plus 45/45 existing; focused existing pgTAP 433/433; `npm run check` and webpack build passed. Default Turbopack build failed on the known external `node_modules` worktree junction. Local ledger 95, synthetic user/org residue zero, and `git diff --check` passed.
- [x] Completed changed-file security review and clean diff check. Committed F-1 as `45534f4` and F-2 as `dc990aa`; recorded both in `B2_LOCAL_HANDOFF.md`. This local handoff is the final documentation commit; stop before remote delivery for independent security review.

---

# V2-009 B3 Personal PIN + Multi-Organization Login + Gateway — LOCAL COMPLETE (2026-11-14)

- [x] Recovered clean base `development` at `7865e0c804f4460f9ddc27fd53b3f86eb49d0124` (PR #328 merged) and established isolated worktree `.tmp/v2-009-b3-f6` on branch `feature/v2-009-b3-personal-pin-gateway`.
- [x] Confirmed root cause for F-6 multi-organization PIN defect: organization-scoped hashing (`authpw:${orgId}:${pin}`) broke Supabase Auth single-password invariant for multi-org users, and table-wide `UNIQUE (synthetic_email)` prevented a user from having valid credentials in multiple organizations.
- [x] Applied forward migration `supabase/migrations/20261114173000_v2_009_b3_passcode_credentials_multi_org.sql` locally, dropping table-wide `passcode_credentials_synthetic_email_key` while preserving per-org `(organization_id, profile_id)` and `(organization_id, locator)` unique constraints and adding btree indexes; verified ledger 95 → 96.
- [x] Implemented canonical person-level password hashing (`createPersonAuthPassword(passcode)`) in `src/lib/passcode-security.ts` using peppered HMAC-SHA256 with domain separation `authpw:person:${passcode}`.
- [x] Updated credential verification in `src/features/auth/data/passcode-verify.ts` and `src/features/kiosk/actions/kiosk-clock-actions.ts` to check person-level password first, legacy org-derived second, and legacy raw third; automatically migrates legacy and derived accounts to person-level password on successful authentication.
- [x] Updated `src/app/api/auth/register/route.ts` and `scripts/bootstrap-owner.mjs` to set canonical person-level password on user creation.
- [x] Corrected stale passcode error message in `src/app/api/auth/passcode/route.ts` from "6–8 digits" to "4-digit".
- [x] Implemented multi-organization credential synchronization on login in `src/app/api/auth/passcode/route.ts` with 23505 collision safety.
- [x] Implemented multi-organization locator rotation and compensating reverts in `src/features/auth/data/passcode-rotation.ts` with collision pre-checks and severity reporting (`"recoverable"` vs `"locked_out"`).
- [x] Enforced authority preservation in `src/app/api/auth/passcode/reset/route.ts`: single-organization managers cannot reset multi-org or Overall role members (denied HTTP 403); requires Overall Owner (`overall_roles.role = 'owner'`). Audits across all affected organizations.
- [x] Validated with negative controls: pgTAP `0087` 13/13 passed (6/13 failed on ledger 95 prior to migration); existing pgTAP `0084`..`0086` passed (108/108).
- [x] Real Docker PostgreSQL & GoTrue end-to-end suite `tests/local/v2-009-b3-personal-pin.local.test.ts` 6/6 passed; local authority suites passed (12/12).
- [x] Full quality gates passed: `npm run check` (Prettier, ESLint 0 warnings/errors, TypeScript clean), `npm run test` (307 files, 4,186 passed), `npx next build --webpack` (clean production build), and `git diff --check` (clean).
- [x] Recorded local handoff in `docs/v2.0/features/009-final-gate-release/B3_LOCAL_HANDOFF.md`.

## Current State & Next Step

The local database is ledger 96 with zero lingering test data. All B3 implementation code, migrations, tests, and documentation are complete and validated locally. Next exact action: commit the local B3 slice on `feature/v2-009-b3-personal-pin-gateway` and halt for independent security review. No remote push, PR creation, PR merge, or hosted database migration is authorized.

# V2-009 B5 ? Universal PIN login ? SOURCE VALIDATED

- [x] Read approved owner handoff, source contracts and security/UI guidance.
- [x] Fetch and verify B4 development/main; create isolated B5 worktree.
- [x] Verify local ledger 96; record bounded implementation decisions.
- [x] Implement database-owned global claims, durable lifecycle, quotas and provisioning paths.
- [x] Implement PIN-only root, legacy enrollment and fresh server navigation; remove pending-profile UI.
- [x] Verify focused local Auth/Postgres, grants/RLS, browser and required static/build gates.
- [x] Review changed security/accessibility/tenant surfaces; update local types and recovery handoff.
- [x] Prepare one reviewable B5 commit and unmerged PR delivery into development.

Validation: npm run check PASS; full Vitest 310 files / 4,210 passed / seven existing
skips. One additional uncertain-reservation regression was added afterward; final
changed Auth boundaries 25/25 and binding/lifecycle 16/16 PASS. Local Auth/Postgres
9/9; pgTAP 22/22; desktop/mobile real local login ? picker ? persisted workspace
2/2. Final migration replays in a rolled-back local transaction; ledger 97 and
zero B5 Auth fixtures remain. Production webpack build PASS (shared node_modules
junction requires webpack, as in B2/B3). Empty-env enrollment prerender was fixed;
final targeted format/lint and build typecheck pass. Existing Neon absence is
handled by the app during browser checks; no external operational data was read.

Delivery contract: commit and push only feature/v2-009-b5-universal-pin-login,
create one PR into development, allow its normal CI, never merge or dispatch CI.
Exact final commit/PR/check status belongs to GitHub metadata and the final report.
No hosted operation, credential alteration, migration or deployment was performed.
Hosted ledger 91 is the supplied baseline, not re-attested live in this session.
Main baseline remains 5e5b7747693b6e81014eafdf299b87e56c3f033d.

Next owner gates: independent B5 security review, enrollment approval, DEV recovery
and migration rehearsal/authorization, manual existing-QA login acceptance, then
Production governance with distributed-abuse controls and Overall Owner step-up.
See docs/v2.0/features/009-final-gate-release/B5_SECURITY_HANDOFF.md.

## V2 Stage D3A — trusted request attribution candidate (2026-11-15)

- [x] Start isolated local branch `feature/v2-d3a-trusted-attribution` at accepted development `ec06ce95`.
- [x] Route global and legacy PIN fingerprints through the validated Vercel ingress address helper; fail closed to `unknown` without trusted Production ingress.
- [x] Verify focused tests (17/17), changed-file ESLint and TypeScript typecheck.
- [ ] Owner review of uncommitted candidate; distributed many-IP protection and Overall Owner step-up remain separate release blockers.

No push, PR, merge, hosted write, Production deployment or broad test campaign.

## B5 PR #331 browser regression correction - validated

- [x] Confirm clean existing branch at ec382cf42b397181a3d7b5695a6808febed640e9; read existing CI job 132599214341/run 43644527746.
- [x] Trace empty root slug through RestaurantEntry into demo inventory export context and payroll statement restaurant slug. No inventory/payroll business-rule defect.
- [x] Restore configured demo root slug (fallback the-monks) using loadPageData's existing demoMode result. Real root remains empty/universal; scoped links unchanged.
- [x] Exact four failed desktop browser scenarios pass (4/4), including combined monthly statement and all three CSV exports; assertions unchanged.
- [x] Entry component tests pass (24/24), including configured demo, fallback, real universal root and scoped deep links. Targeted Prettier/ESLint and npm run typecheck pass; git diff --check clean.
- [x] Prepare one scoped correction commit/update to existing PR #331; delivery SHA and normal CI status are reported in GitHub metadata and final response.

Only restaurant-entry.tsx, its test and this checklist changed. Prior B5 unit,
Auth/Postgres, migration and browser evidence is reused; no broad suite/build or
security campaign repeated. Existing security handoff remains accurate: this
correction affects only demo presentation context, not authentication/authorization.
No database access, migrations, credential changes, manual deployments, Production
or main changes. PR #331 remains unmerged; next gate is independent focused B5
security review followed by owner approval for any development merge.

## B5 post-security-review A/B correction

- [x] Verify reviewed PR head 82d5a9d and reuse its green application/database/browser/Vercel CI.
- [x] Require matching active credential/membership for ordinary universal login; preserve canonical Overall role exception and clear session on denial/query error.
- [x] Introduce typed global/organization collision, database error and reconciliation classifications; preserve checked rollback and locked operations.
- [x] Targeted unit tests 38/38 PASS; local organization-collision login -> enrollment -> 409 -> successful replacement 1/1 PASS (nine unrelated local scenarios intentionally skipped).
- [x] Targeted format/lint and typecheck PASS; no migration, broad suite, build or kiosk campaign.
- [x] Record deployment-order hazard and nonblocking C1-C6 observations; prepare one existing-PR update, without merge/deployment.

Only A/B authentication/error handling, focused tests and this handoff changed.
No hosted access or credential changes. Local test fixtures were newly created
and removed by the loopback-only harness. Migration and database model unchanged.
Next: normal new-head CI and owner review; enrollment policy approval, development
merge authorization and separate Hosted DEV preflight/backup/rehearsal remain gates.

## V2 Stage D3A.1 — local release-control candidate (2026-11-15)

- [x] Verify accepted `development`/`main` refs and preserve uncommitted D3A attribution changes.
- [x] Identify existing Vercel Hobby/auto-assignment, direct Data API, recipe Storage, Auth and cron writer paths without hosted changes.
- [x] Replace automatic main-push migration with fail-closed manual SHA/project/receipt/ledger guard and non-cancelling Production concurrency.
- [x] Pin the exact 97 approved migration versions and file content; reject the shelved executor.
- [x] Canonicalize trusted IPv6 attribution without changing kiosk behavior.
- [x] Run local release-control simulation 3/3, focused attribution/auth tests 18/18, changed-file formatting/lint, TypeScript typecheck and diff check.
- [ ] Prove ingress, Data API, Storage, Auth, cron and privileged-writer fences on the actual provider under owner authorization.
- [ ] Approve and implement distributed PIN edge admission and Overall Owner step-up; any new DB migration changes target 97 and requires a focused revised rehearsal.

No Production/Hosted DEV write, workflow dispatch, provider setting change, deployment, merge, push, broad CI/test campaign or recovery backup change.

## V2 Stage D3A.2 — lean local release hardening (2026-11-15)

- [x] Reuse D3A.1 worktree and inspect only manual release, writer-boundary and sensitive-operation paths.
- [x] Require an owner-approved `production` environment value in the manual guard; locally disable automatic Vercel Git deployments from `main`.
- [x] Confirm a route-only Overall Owner hold is insufficient: direct `provision_organization` and `memberships.roles` writes remain available at ledger 97.
- [x] Prepare one scoped WAF PIN rule and a minimum writer-fence/compatibility decision in the existing release handoff.
- [x] Validate the changed release guard and Vercel config: local release tests 3/3 PASS; changed-file ESLint, Prettier and diff checks PASS after one formatting correction. D3A.1 attribution 18/18 is reused unchanged.
- [ ] Future owner/provider: establish the live writer fence, database-level sensitive-action hold or step-up, and first-merge deployment suppression before release.

Conan's narrower Payroll scope is accepted as the V2.0 target; Raj's existing identity is the intended future Overall Owner; test-account privilege changes and Liquor Tap remain held. No hosted or provider mutation, deployment, merge, push or recovery-artifact change.

## V2.0 integrated release candidate — 2026-11-15

- [x] Reuse D2/D2b, Stage C and D3A evidence; verify accepted development/main refs once.
- [x] Retain manual, SHA/project/receipt/ledger-pinned Production migration workflow; update exact manifest to 98 after the new forward migration.
- [x] Add database-level sensitive-action hold and route-level privileged credential-recovery hold; preserve ordinary Team and same-org staff recovery.
- [x] Validate migration 98 against a disposable Production-shaped schema/data restore and focused pgTAP; verify row-count invariants and destroy the copy.
- [x] Verify Vercel staged-deployment capability and inspect the actual team/project/firewall read-only.
- [x] Complete changed-code static/focused checks and security diff review.
- [ ] Commit and open one integration PR into development; require exact-head CI and review before merge.
- [ ] Prove a reversible old-writer fence, including Auth credential mutation, Storage and privileged writers; configure staged domain assignment and the single PIN edge rule.
- [ ] Only then establish a fresh coherent encrypted recovery checkpoint, apply the approved 62-to-98 migration set, perform exact-ID identity/bootstrap work, stage and smoke the app, and reopen.

Current state: Production is still at ledger 62; no hosted write, deployment, provider-setting change or new backup was performed in this integrated pass. Migration 98 passed 13/13 focused pgTAP assertions on local and Production-shaped copies. The separate documentation worktree remains untouched; its historical handoff was copied into this candidate for one integrated review.

Final local pass: affected organization-model pgTAP 31/31; changed Auth/attribution Vitest 24/24; release guard 3/3; targeted Prettier, ESLint, TypeScript and `git diff --check` pass. The prior 35-migration and Stage C evidence was reused.

## Final owner policy correction and cutover

- [x] Restore four-digit-PIN Overall Owner behavior and approved 62-to-97 migration target; remove candidate migration 98 and sensitive-action route hold.
- [x] Revalidate only the changed release guard, 3/3.
- [ ] Push correction and integrate one reviewed PR into development.
- [ ] Verify reversible old-app/Data API/Auth/Storage/job/privileged writer isolation and staged Vercel domain assignment.
- [ ] Capture a fresh coherent encrypted cutover recovery point, apply 62-to-97 once, complete approved exact-ID assignments and production configuration, deploy and smoke.

The owner accepts the residual four-digit-PIN risk. This does not waive tenant authorization, migration compatibility, backup, identity or recovery checks. Production remains unchanged at ledger 62.

# V2.0.1 — Organization and branch creation (active)

- [x] Read request, applicable project instructions and V2 docs; inspect the clean feature worktree and existing provisioning, Locations, and context code.
- [x] Fetch and verify refs: `development` `6c3918c` was strictly six commits behind `main` `cc87e1f`; fast-forwarded remote development to `cc87e1f`. Created one isolated feature worktree because unrelated untracked recipe files blocked checkout in the original worktree.
- [x] Record approved feature contract, data, authorization, UI states, risks and tests.
- [x] Implement the System Administration organization list and create form with server authorization; focused action, form, page and Settings tests pass.
- [x] Connect post-create branch administration and canonical context navigation; focused Locations tests pass, including failure/retry and cross-organization denial.
- [x] Run focused tests (29), pgTAP (159 assertions), desktop/mobile Playwright (8), `npm run check`, full Vitest (4,241 passed, 7 existing skips), and webpack production build. Default Turbopack build could not resolve Next outside this worktree; webpack build verified both new routes as dynamic.
- [x] Review security, accessibility, tenant isolation and staged diff: owner gate is server-side and RPC-enforced; branch actions and context switching reverify organization/location; no migration, credentials or unrelated paths are staged.
- [ ] Commit and open the development PR.
- [ ] Validate exact-head CI and hosted DEV pilot; merge to development if gates pass.
- [ ] Review and seek owner approval for development → main; verify Production after approved release.

Original worktree untracked files remain untouched. No V2.0.2 work is authorized in this task.

---

# V2.0.1.1 — Cross-organization employee membership (Active)

- [x] Read request, active project guidance, and relevant feature/data/UI contracts.
- [x] Fetch main and development; verify ancestry; fast-forward local development; create isolated feature branch.
- [x] State data, authorization, UI states, risks, and tests in the feature spec.
- [x] Implement Overall Owner roster discovery and audited membership action (focused tests and typecheck pass).
- [x] Integrate Add Existing Employee in Staff Assignments and hand off to existing branch editor (dialog tests pass).
- [x] Add focused tests and verify duplicate/inactive/security behavior (11 new tests; related 51/51; focused pgTAP 132/132).
- [x] Run focused local pgTAP, existing staff-assignment Playwright, check, test, webpack build and diff review.
- [ ] Run authenticated cross-organization browser acceptance on hosted DEV with a synthetic or approved test employee.
- [x] Commit one reviewed local feature head.
- [ ] Push feature head, open PR, and record exact-head CI (remote development synchronization is pending after automatic approval review rejected that push).
- [ ] Hosted DEV acceptance, reviewed release, Production smoke, and owner-controlled membership acceptance.

Preflight: main `e7a063f38ff76948ff410ffa44677709eada838a`, development `bd86283ec86186a02af0ee6b953d0e37ccd3f120`. Local development fast-forwarded; automatic approval review rejected the remote development push, so remote synchronization is pending. Original root worktree has unrelated untracked files and remains untouched.

Local evidence: focused app tests 51/51; full Vitest 4,252 passed and 7 skipped; focused pgTAP 0054/0058/0083/0084 132/132; existing mocked staff assignment Playwright 10/10 on desktop/mobile; `npm run check` passed; `npm run build -- --webpack` passed. Default Turbopack build cannot resolve Next from this isolated worktree, the same known V2.0.1 worktree limitation. The authenticated cross-organization browser flow and actual PIN/context verification remain pending for hosted DEV.

---
