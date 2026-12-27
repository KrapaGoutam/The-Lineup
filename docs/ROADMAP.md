# Feature Roadmap

Each item is one or more vertical pull requests. Create `docs/features/<slug>.md` before implementation.

## The Lineup V2.0

Status: In progress. V2-001 and V2-002 COMPLETE; PR #282 closed V2-002.005. V2-003.001 Active Organization / Location Context Resolution is next / not started. Main and Production untouched.

Scope:
Multi-organization, multi-location, scoped roles, location configuration, Attendance V2 and Clock Kiosk.

Canonical roadmap:
`docs/v2.0/ROADMAP.md`

## Pending Recipe Detail redesign

- [x] **Recipe Detail Editorial Redesign - Concept E** (#230; implemented on `feature/recipe-detail-editorial-concept-e`, merge to `development` tracked by its PR): implement the [approved reference](design-reference/recipes/recipe-detail-concepts/README.md), including responsive stacked variants, presentation states, centered single-recipe flow, light/dark accessibility and targeted regression tests. Recipes V1 core is complete; the redesign is implemented (single canonical image limitation noted in STATUS).

## Phase 0 — Foundation

- [x] Project scaffold, pinned dependencies, agent contracts, CI, and design direction
- [x] Initial domain schema and RLS baseline
- [x] Pure rotation recommendation engine and unit tests
- [ ] Link a new Supabase project and generate types
- [ ] Link a new GitHub repository and Vercel project

## Phase 1 — Shared foundation

1. [x] Restaurant-scoped passcode shell, role modes, hours, local clock, and countdown (self-serve registration replaced the original manager-reviewed access request UI — see Phase 3, Feature 005)
2. [x] Link hosted Supabase and create the first owner/invite through the setup runbook (Feature 015, Phase A)

## Phase 2 — Three operational modules

3. [x] Weekly/monthly Morning, Evening, and Full Day roster with defaults, optional overrides/ranges, and publish state
4. [x] Flexible table-allocation columns, auto rows, manager clear, undo, and redo (any-column writes replaced the original employee-self-column-only rule — see Phase 3, Feature 011)
5. [x] Interval-based tip split with active-floor suggestion, cent accuracy, manager controls, and employee-own estimate
6. [x] Connect the interactive reference UI to hosted Supabase mutations and Realtime subscriptions (Feature 015, Phases B–E — schedule, table allocation (the first module with a live Realtime subscription), tips, registration, team designations, and CSV import all wired)

## Phase 3 — Post-MVP scope changes

11. [x] Self-serve registration with immediate active-server membership and manager/owner role promotion (Feature 005)
12. [x] Four-digit passcodes with a degrading, exemptible organization-wide rate limit and manager-clearable lockout (Feature 006)
13. [x] Bulk schedule CSV import: template, preview, per-row errors, draft-only commit (Feature 008)
14. [x] Add any active employee to the rotation, scheduled or not (Feature 009)
15. [x] Reorder servers in the live rotation without disturbing recorded rounds (Feature 010)
16. [x] Drop the self-or-manager write restriction on the allocation board; cross-column edits are always attributed with no reason mechanism (revised twice post-ship); the board locks once tips are finalized until a manager/owner reopens it (Feature 011)
17. [ ] Mobile/tablet responsive pass, including the allocation board's narrow-screen restructure (Feature 007 — specced, not yet implemented)
18. [x] Light/dark theme toggle, persisted, OS-preference-aware on first visit, full contrast-audited light palette including all seven server accents (Feature 012)
19. [x] Virtual numeric keypad on login, additive alongside the typed passcode input, tablet/phone only (Feature 013)
20. [x] Team designations — Owner/Manager/Assistant Manager/Staff, a label over the existing role model with Manager and Assistant Manager granted identical full permissions (Feature 014)

## Table Allocation V2 — Part 1 (DONE on `development`; `main` awaits approval)

Tracking: parent #101, milestone "Table Allocation V2 — Part 1", Project #4. Plan and evidence: `docs/features/table-rotation-multi-view/`.

| Stage   | State                                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DONE    | Merged into `development` (PR #131, `589b470`); issues #101–#105, #107, #108, #110, #129 closed; milestone closed                                            |
| DONE    | 1A database integrity · 1B trusted mutations · 1C read model · 1D undo/redo · 1E client/realtime · 1F real-mode validation (see report)                      |
| DONE    | Since Part 1: Tasks V1, #134 production-build Realtime fix, #109 Table Allocation UX consistency (below). Infrastructure (#111–#113) is PR #135 — still open |
| PART 2  | Multi-organization / multi-location, per-location modules, internal Attendance / Clock In-Out                                                                |
| PART 3  | MCP / AI integration                                                                                                                                         |
| BLOCKED | Production parity: expected Supabase project not reachable from this tooling context (#111)                                                                  |

### Backlog (deferred on purpose — do not start inside Part 1)

- #106 `private.has_org_role` still honors `organizations.created_by` (board mutation path already membership-only).
- Rotate the Neon attendance credential (DEV `NEON_DATABASE_URL` equals PROD's; operator task).
- ~~Picker taking over a held table with explicit confirmation~~ — done in #153: every assignment origin shares one Transfer / End + Assign / Cancel dialog.
- Hosted real-mode suites (`npm run test:real`, `test:real:ui`) in a protected CI job with DEV secrets.
- Part 2: user → organization membership → location access; per-location module toggles (Table Rotation, Tips); Attendance = External / Internal The Lineup / Disabled with Clock In/Out.

## Tasks V1, #134, #109 (DONE on `development`; `main` awaits approval)

Tracking: Tasks parent #136 (closed), milestone "Tasks V1" (closed), T1–T8 = #137–#144 (closed), Project #4 Done. Merged via PR #145 (merge commit `4c393d3`). Plan and evidence: `docs/features/tasks-v1/`.

| Stage           | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DONE            | ✅ Table Rotation V2 Part 1 · ✅ Tasks V1 · ✅ #134 production-build Realtime fix (PR #147, merge commit `50fbd02`) · ✅ #109 Table Allocation UX consistency (PR #149, merge commit `a34af14`) · ✅ #153 Table Allocation cross-view integrity & conflict actions (PR #156, merge commit `aaf11f0`) · ✅ PR #135 DEV Preview & CI reliability (merge commit `23e38a9`, #133 closed) · ✅ Numeric Grid input → canonical physical table (#157, PR #158, merge commit `f8fa191`) |
| PLANNED / NEXT  | ⬜ #154 Tasks notifications — Opening / Closing only · ⬜ #155 Tips V2 — Corrections, History & Analytics · DONE: ✅ release-readiness audit — **NO-GO** (2026-10-26; PROD migration path broken #111/#161, release skew #113; see `docs/releases/release-readiness-2026-10/`) · NEXT: ⬜ clear release conditions C1–C8; `main` = owner approval only                                                                                                                          |
| PART 2          | ⬜ multi-org / multi-location / module configuration / internal attendance                                                                                                                                                                                                                                                                                                                                                                                                      |
| PART 3          | ⬜ MCP / AI integration                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| TASKS DEFERRALS | custom recurrence intervals, per-org categories, everyone-on-shift, automatic shift handoff, manager verification, per-assignee completion, push/email/SMS, Realtime invalidation after #134 (see `tasks/backlog.md`)                                                                                                                                                                                                                                                           |

## Next development cycle (owner order, set 2026-10-26)

Production release **complete** (PR #163, `main` `d08eb4e`). Everything below is on `development`; nothing here is released.

| #   | Item                                                                                                                                                                                                                        | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Table Allocation — same-server repeat-table lifecycle** (#166, PR #167, merge commit `a9a1edf`; plan/evidence `docs/features/same-server-repeat-table/`)                                                                  | ✅ merged into `development` (DEV migration `20261026150000`; PROD not touched)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2   | **Bar Inventory V1** (#168) — Dashboard · Inventory · Manage, vendors, CSV/XLSX import/export, column filters, history, analytics, vendor ordering recommendations                                                          | 🔧 **IN BUILD** — decisions D1–D8 locked, BI-0 → BI-7 merged, BI-8 in four slices (8a exports and 8b import engine merged; BI-0 → BI-10 merged; BI-11 final gate GO (PR open) — owner decisions pending on the export audit log and light-theme contrast) (`docs/features/bar-inventory-v1/`); phases BI-8b → BI-11 via `feature/bar-inventory-*` PRs into `development`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 3   | **Bar Inventory — Vendor Order Drafts V1** (#190) — Order Drafts tab, one active draft per vendor and location, Order Qty vs Suggested Order, Copy / CSV / XLSX, Mark Sent, Sent history; Mark Sent never changes inventory | ✅ **VOD-1** (PR #193 `876be20`), **VOD-1.1** (#195) and **VOD-2 UI** (PR #196 `292ca1a`) merged; **VOD-3 sharing / export / Mark Sent / Sent history COMPLETE** (PR #198, merge commit `64e3007`; Copy Order, CSV/XLSX, Mark Sent, paged read-only Sent history; no migration; exact-head CI 3 of 3 green; details in `docs/features/bar-inventory-vendor-order-drafts-v1/IMPLEMENTATION_REPORT.md`); Mark Sent never changes inventory; no automatic email, SMS or vendor transmission exists in V1; ✅ **VOD-4 hosted DEV final gate COMPLETE — GO** (2026-10-27; real RLS, roles, two-context `PT409`, Mark Sent with no inventory mutation, Sent history paging, host-tablet WebKit and server-mobile all green; one low-severity defect fixed in PR #200 at `f3b0e0d`). **Vendor Order Drafts V1 is complete** (#190 closed); Tasks T-1 PARKED at `03d5d45` with no PR — resumes in a separate session                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 4   | **Tasks Today — management staff visibility** (#169) — All Staff / My Tasks / per person, staff name on each task                                                                                                           | 📐 **Tasks V1.1 plan merged** (T-0, PR #189); ✅ **T-1 COMPLETE** (default Tasks landing, `?tab=` module addressing, `/r/<slug>?tab=`; no migration); ✅ **T-2 Management Today COMPLETE** (PR #205, merge commit `46ea022`) (All Staff / My Tasks / person on Today for Owner, Manager, Assistant Manager; staff name on every row; staff unchanged; no migration); ✅ **T-3 Notification narrowing COMPLETE** (#154, PR #207, merge commit `3a442a6`; one migration `20261028090000`, gate in `private.tasks_notify`: ordinary `kind = 'task'` notifications suppressed, Opening/Closing kept, audit untouched); ✅ **T-4 Opening reminder engine COMPLETE** (#154, PR #209, merge commit `796cff3`; two migrations `20261028100000` + `20261028100100`, `public.task_opening_reminders_sweep`, stages open / +15 / +30, applied to hosted DEV; no UI); ✅ **T-5 Opening reminder popup + catch-up UX COMPLETE** (#154, PR #211, merge commit `53c94d2`, no migration; one newest-actionable popup, older catch-up rows stay unread history, wake-up, demo parity); ✅ **T-6 final gate COMPLETE — GO** (real host-tablet WebKit 289/289, desktop 289/289, server-mobile 287 + 2 skips, pgTAP 42 files / 1297, Vitest 1689, hosted DEV 19/19 + real-mode popup 3/3, TS-050 PASS, DEV = repository = local at 54 migrations; one hydration-marker race fixed; no migration). **Next: final Tasks V1.1 audit / release-readiness review; no `development -> main` without explicit owner approval** |
| 5   | **Tips V2** (#155) — corrections, history, analytics                                                                                                                                                                        | 📋 planned (unchanged)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 6   | **Recipes V1** — categorized, numbered cocktail recipe book: List View, Picture Book, Perfect vs House detail, management editor, images (plan: `docs/features/recipes-v1/`)                                                | 📐 **R-0 planning COMPLETE** (PR #221, merge `26cceaf`) (docs only: architecture, data model, RLS/Storage, UI contract, source mapping, 160-scenario test matrix, R-1/R-2 work order); **R-1 NEXT** (Codex GPT-5.6 Sol, high, NEW session: schema/RLS, categories, numbering, import mechanism, nav, List View, detail, search, read); **R-2 PLANNED** (Codex: editor, Copy Perfect → House, archive/restore, images, Picture Book, filters, polish) then **R-2g** final gate (Claude Code Local Windows); then release-readiness audit and explicit owner approval before `development -> main`. Part 2 ON HOLD. PROD untouched                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Infrastructure follow-ups (independent of the product order): #111 `deploy-migrations` · #113 migration/app sequencing · #164 deferred Production smoke checks. Bar Inventory's **release phase is blocked on #111/#113**; its build phases are not.

## Infrastructure — DEV Preview & CI Reliability (ACTIVE / RELEASE PREP)

Tracking: parent #133, milestone "Platform / CI Reliability", Project #4, PR #135 (open, not merged). Plan and evidence: `docs/features/dev-preview-ci-reliability/`. PR #135 is **not Done until merged**: it is reconciled with `development` and waits on the owner's manual Preview smoke gate.

| Stage  | State                                                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| ACTIVE | 🟡 PR #135 DEV Preview / CI Reliability — INFRA-A Preview/Dev → DEV · INFRA-B Database CI registry · INFRA-C guards · INFRA-D docs/tracking |
| NEXT   | ⬜ Release-readiness review (separate step; then the owner decides `development → main`)                                                    |
| PART 2 | ⬜ multi-org · multi-location / branches · module configuration · internal attendance                                                       |
| PART 3 | ⬜ MCP / AI integration                                                                                                                     |

## Phase 5 — Pilot hardening

7. Accessibility and host-stand field test
8. Performance/load test for concurrent board writes
9. Backup, recovery, usage monitoring, and incident runbook
10. CSV/PDF export and configurable restaurant policies

POS, reservations, payroll, SMS, and native apps require separate product discovery after pilot evidence.

## Recipes V1 R-1 checkpoint

Recipes V1 R-1: R1-A/B/C complete; R1-D local validation complete, PR #223 merged to development. R-2 remains next.

## Recipes V1 — owner acceptance checkpoint

Completed: Concept E design reference and implementation (#232); independent audit fixes (#233). Owner acceptance QA must-fix merged in PR #235; remaining acceptance work ([#234](https://github.com/KrapaGoutam/The-Lineup/issues/234)) is SHELVED / LATER. Pending: owner browser retest, deferred polish and owner decisions, Staff acceptance, persistent DEV/full Recipes + Inventory review as applicable, release-readiness audit, explicit Production approval, and eventual development → main. Part 2 and Part 3 remain on hold. Release is NO-GO.

## Recipes V1 current phase ordering — 2026-10-29

This ordering supersedes the owner-retest-next ordering above.

- **Current checkpoint: Recipes + Inventory integration sanity pass — COMPLETE / GO** on development `508cab9584bb77aacee89107f2d6940314b47214`; merge after exact-head CI. [Evidence](features/recipes-v1/TEST_MATRIX.md#recipes--inventory-integration-sanity--2026-10-29); #220 tracks PR/CI/merge.
- **Following: Recipes V1 release-readiness audit — new independent session.** Not started here.
- **SHELVED / LATER:** owner browser acceptance retest (#234).
- **SHELVED / LATER:** deferred Recipe Detail RD-E-005/007/008 and owner decisions/polish O-1–O-4.
- **SHELVED / LATER:** Staff acceptance TC-19.
- **SHELVED / LATER:** persistent DEV realistic-data owner review.

All shelved items remain tracked; release readiness/Production/main promotion are not approved by this sanity result. Milestone #7 stays open; Part 2/3 remain on hold.

## Recipes V1 phase ordering after the release-readiness audit — 2026-10-29

This ordering supersedes the "Following" line above.

- **COMPLETE:** Concept E implementation (#232, #233); Concept E must-fix (#235); Recipes + Inventory integration sanity (#236); **release-readiness audit — GO to Production preflight** ([report](features/recipes-v1/RELEASE_READINESS_AUDIT.md)).
- **SHELVED / LATER:** owner browser acceptance retest (recommended on the release candidate); deferred Recipe Detail polish (RD-E-005/007/008, O-1–O-4); Staff manual acceptance TC-19; persistent DEV realistic-data owner review.
- **CURRENT:** Release Candidate Validation + Production Preflight (#238): DEV-only reorder fix and guarded Production importer implemented; live DEV 62/62, PROD 54 with eight pending; [execution plan](features/recipes-v1/PRODUCTION_RELEASE.md). Local validation passed; exact-head PR CI/review pending.
- **FOLLOWING:** Owner Production approval, after recovery evidence, canonical Recipe payload/warnings and Inventory initialization-or-empty decision are resolved.
- **THEN:** Production execution (P0–P14); no Production write or main promotion in the current checkpoint.
- **LATER:** Production DB/Storage changes (7 migrations); Bar Inventory data injection only if actually required; Recipe Production import tooling approval and dry run; Recipe Production injection; `development → main`; Production smoke; release closure.

Part 2/3 remain on hold. #220, #234 and milestone #7 stay open.

## V2.0.14 — Kiosk Attendance Management (planned)

Four phases, single Production release after Phase 3: P1 kiosk management foundation, P2 attendance workspace, P3 automatic clock-out + final gate, P4 release. See `docs/features/v2-0-14-kiosk-attendance/`. Later versions V2.0.15 – V2.0.18 are roadmap entries only, not started.
