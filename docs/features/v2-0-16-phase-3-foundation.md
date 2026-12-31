# V2.0.16 Phase 3 - Shared design foundation

Status: implemented on `feature/v2-0-16-p3-foundation` (PR target `feature/v2-0-16-revamp`), not published, not merged.
Authorization: owner approval of D-1, D-2, D-3, G0 and G1 (2026-12-30). Phase 3 only.

## Outcome

One application-wide design foundation that Phase 4A-4F consume: self-hosted Geist, a single reconciled token set (light and dark), the Review 2 accessibility corrections, shared primitives, a restyled shell and a frozen print layout contract. No module business workflow, route, authorization, data, migration or dependency changed.

## Non-goals (not done here, owned by later packages)

Dashboard and Allocation, floor coordinates, Schedule, Tasks and Chore Wheel, Attendance analytics, Tips, Payroll, FINANCE-01, Staff Kiosk and Kiosk Management, Inventory, Cooler, Recipes, Team and Settings, the Option B sign-in screen, the Print Management settings UI, preference storage, service duration (SD-01).

## What changed

- Fonts: `src/app/fonts/` (Geist Variable, Geist Mono Variable, `OFL-LICENSE.txt`) loaded by `next/font/local` in `layout.tsx`. No external font request.
- Tokens (`globals.css`): Review 1 palette (canvas, surface, inset, ink, muted, accent, plaque), `--input` is now the >= 3:1 control border while `--border` stays decorative, radius scale, `--motion-fast`. The decorative body glow gradients were removed (the approved canvas is flat).
- Shell (`restaurant-operations-app.tsx`, classes only): secondary navigation tabs use the same underline selected state as the primary tabs, Settings exposes `aria-current`, panel radii use the scale, the countdown pill lost its shadow. No logic, route or role-visibility change.
- Primitives (`src/components/ui/`): Table, Toolbar, Tabs/TabPanel, SegmentedControl/ViewSwitcher, Popover, Menu, Sheet, ConfirmDialog, Skeleton/LoadingRegion, EmptyState, ErrorState, NumericKeypad, plus `roving-focus.ts` and `use-native-dialog.ts`. Button gained `destructive`; Dialog gained `initialFocus` and `busy`.
- Sign-in keypad: the private copy in `login-screen.tsx` was replaced by the shared `NumericKeypad` with identical markup; the existing login tests pass unchanged.
- Print contract (`src/components/print/`): `report-layout.ts` (template, request, `resolveReportLayout`, `pageRuleCss`) and `report-table.tsx`; `.report-table` styles. See the contract section of `docs/DESIGN_SYSTEM.md`.

## Authorization, data and rollback

No data, schema, RLS, RPC, route or permission change. Rollback is a revert of the Phase 3 PR.

## Tests added

`src/app/design-tokens.test.ts` (palette, contrast, fonts), `src/components/ui/foundation-primitives.test.tsx` (every primitive, keyboard and ARIA), `src/components/print/report-layout.test.ts`, `report-table.test.tsx`, and two assertions in `src/app/print-stylesheet.test.ts`.

## Contract for later packages (frozen)

- 4C renders reports by calling `resolveReportLayout(template, request)` and printing exactly `visible`; it never reads a hide request directly.
- 4F builds the Print Management screens over the same types; any persistence (per-browser or organization) is a separate approved package and feeds `ReportLayoutRequest`.
- Required fields are declared per template (`required: true` with a reason) in the renderer's template definition, not in settings.

## Verification record (final tree)

- Playwright against a production demo build: desktop 368/368; host-tablet 367 passed, 1 skipped; server-mobile 360 passed, 7 skipped, 1 failed (superseded: see Remediation; final tree server-mobile 361 passed, 7 skipped).
- The one failure, `bar-inventory-import.spec.ts:221` (server-mobile only), is deterministic on this branch and passes on 6147ca3. After the first click on "Import now" the confirm dialog closes; the second click of the double-click lands on the Import-history "Filters" button, which opens a sheet that then blocks the next click. Geist metrics change the dialog height, so the click point now coincides with that button. It is a pre-existing double-tap hazard (a closing dialog exposes the page beneath it) that the layout change surfaced. server-mobile is not part of CI (CI runs desktop only). Not fixed in Phase 3; the test expectation was not changed. Owner decision: address with the Import-history redesign (4D) or earlier.
- One expectation was changed deliberately: the light focus ring in `recipes-inventory-integration.spec.ts` (`#9a4a00` to `#9a4607`) follows the approved accent token.
- An earlier run showed `recipes-detail.spec.ts:12` (WebKit) and `recipes-editor.spec.ts:165` failing; both passed (8/8 and in the full suites) on a freshly rebuilt tree, so those were stale-server artefacts, not regressions.

## Remediation (owner-authorized, 2026-12-30)

**Server-mobile Import regression: fixed in the shared foundation.** Root cause: a modal closes on its first click, so the second click of a double-click (`event.detail > 1`) lands on whatever control now sits under the pointer. This was possible before Phase 3 (any dialog in the app); Geist's metrics moved the Import-confirm button over the history Filters button on a Pixel 7. Fix: `swallowRepeatClicks()` runs when a modal goes from open to closed and swallows only repeat clicks (`detail > 1`) in the capture phase. It is not a delay: the first genuine click (`detail <= 1`) removes the guard and is never blocked, keyboard activation (`detail 0`) is never blocked, and it expires by itself after 700 ms. Import still submits once (the confirm button is disabled while committing). Tests: 3 new unit tests (the first fails without the fix), plus an e2e assertion that no dialog is left open. The original test passed 12/12 on server-mobile (it failed 5/5 before). Known limit: it is simulated browser input (Playwright mouse events, Pixel 7 emulation); real-device touch double-tap behaviour is not verified.

**Performance: no code change.** Causes: (1) two preloaded WOFF2 files, 141 KB, which is the whole transfer increase; Mono renders on the first screen (shell/keypad), so its preload is correct; (2) +1 request is next/font's own 1 KB @font-face stylesheet (not duplication); (3) CSS +2.9 KB raw from the shared primitives. Files are already served `immutable` with a one-year max-age and the CSS is gzipped; WOFF2 does not compress further. Repeat visit measured: 300 bytes over the network, all 21 sub-resources from cache, DOMContentLoaded 191 ms cold to 66 ms warm. Subsetting is the only remaining lever and needs tooling that is not authorized. The overhead is a one-time first-visit cost attributable to the approved typography.

## Integration record (2026-12-31)

Owner-approved; PR #377 (base `feature/v2-0-16-revamp`, head `feature/v2-0-16-p3-foundation` `743c114`) merged with a merge commit `89bfb140cf150966b1ba82fea3e888b938f1fe5a` (parents `6147ca3`, `743c114`; history preserved). Remote CI run 52881369517: application (3m36s) and browser-smoke (13m11s) green on the exact head; remote runs the desktop Playwright project only, so host-tablet and server-mobile results above are retained local evidence. Preview environment verified DEV-only by inspecting the client bundle (project ref `opmujepkemwcdxxorhfd`; PROD ref absent; no secret decrypted). `development` and `main` unchanged; no Production deployment; no database workflow. Final Phase 3 performance baseline (for package deltas): static JS gzip 799,438 B, CSS gzip 24,633 B, LCP 292 ms, DCL 32.2 ms, 22 requests on login; warm repeat visit 300 B. Status levels: implementation complete YES; integrated YES; hosted DEV acceptance NOT DONE; Production acceptance NOT DONE (V2.0.16 is not released). Phase 5 items: real-device touch/double-tap, screen reader, physical device, cumulative V2.0.15 comparison.
