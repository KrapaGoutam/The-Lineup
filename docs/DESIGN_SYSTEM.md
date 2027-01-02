# Design System

## Visual thesis

**Midnight dining room:** a calm, high-contrast operational surface designed for dim restaurants, with warm amber reserved for the next action and cool blue for scheduled information. The interface should feel like a precise host stand, not a generic analytics template.

## Surfaces

- Manager desktop: information-dense weekly roster, filters, bulk actions, and conflict review.
- Host tablet: live floor, next-server queue, oversized seat/skip/pause actions, and immediate feedback.
- Server mobile: today's shift, section, live position, and personal schedule.

No marketing hero appears before the operational workspace.

## Tokens

Defined in `src/app/globals.css` as plain hex/rgba custom properties on `:root` (dark, the built-in base) and `:root[data-theme="light"]` (a full override block) — not oklch. `useTheme()` (`src/hooks/use-theme.ts`) resolves a light/dark/system preference to a concrete `data-theme` attribute before first paint, so the CSS itself never falls back to a bare `prefers-color-scheme` media query.

| Token                                 | Dark                    | Light                 | Use                                                                                                                                         |
| ------------------------------------- | ----------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `--background`                        | `#100f0d`               | `#f3f0e9`             | App canvas (Review 1 "Canvas")                                                                                                              |
| `--foreground`                        | `#f3eee5`               | `#1d1915`             | Primary text (Review 1 "Ink")                                                                                                               |
| `--card`                              | `#191714`               | `#fffdf9`             | Fully elevated panels (cards, dialogs, popovers) (Review 1 "Surface")                                                                       |
| `--surface`                           | `#191714`               | `#faf7f1`             | Shell chrome on the canvas that isn't a card (countdown pill, mobile sheet)                                                                 |
| `--inset` / `--muted` / `--secondary` | `#221f1b`               | `#ede9e0`             | Wells, segmented-control track, table header, secondary fills (Review 1 "Inset")                                                            |
| `--muted-foreground`                  | `#b0a99b`               | `#60584e`             | Secondary labels (Review 1 "Muted"); >= 4.5:1 on canvas, card and inset                                                                     |
| `--faint`                             | `#666460`               | `rgba(28,26,23,.4)`   | Tertiary/eyebrow labels (uppercase micro-copy); decorative, not for essential text                                                          |
| `--avatar`                            | `#2a2723`               | `rgba(0,0,0,.08)`     | Avatar chip background                                                                                                                      |
| `--primary` / `--ring`                | `#f2a65a`               | `#9a4607`             | Next action, selected state, focus ring (Review 1 "Accent"); light fill passes 6.46:1 with white                                            |
| `--primary-foreground`                | `#1c1007`               | `#ffffff`             | Text/icons on `--primary`                                                                                                                   |
| `--plaque` / `--plaque-foreground`    | `#2e2318` / `#f2a65a`   | `#221c16` / `#f2a65a` | The single "Next" plaque per screen (Review 1 "Plaque")                                                                                     |
| `--warn`                              | `#f59e0b`               | `#d97706`             | Countdown/attendance "getting close" tier (< 60m, Auto-closed). Light value is 3.1:1 on card, so pair it with text/icon, never colour alone |
| `--ok`                                | `#10b981`               | `#059669`             | Confirmed/paid state                                                                                                                        |
| `--destructive`                       | `#ef4444`               | `#dc2626`             | Destructive/error, and the countdown/attendance urgent tier (< 15m, Open shift)                                                             |
| `--border`                            | `rgba(255,255,255,.12)` | `rgba(0,0,0,.12)`     | Decorative hairlines and dividers ONLY                                                                                                      |
| `--input`                             | `#7a746a`               | `#857a6c`             | **Control border** (inputs, selects, buttons): >= 3:1 on canvas, surface, inset and card (Review 2 correction #1)                           |

Radius scale (px): cell `--r-cell` 8, control `--r-control` 9, table `--r-table` 11, panel `--r-panel` 14, dialog `--r-dialog` 16 (Tailwind: `rounded-cell`, `rounded-control`, `rounded-table`, `rounded-panel`, `rounded-dialog`). State motion is `--motion-fast` (150 ms); the global reduced-motion rule zeroes it.

`src/app/design-tokens.test.ts` parses these tokens and asserts the contrast ratios above (text >= 4.5:1, control borders >= 3:1 on all four surfaces, primary pair >= 4.5:1, focus ring >= 3:1). Edit a token and that test tells you whether the correction still holds. It does not replace real-device or screen-reader checks (Phase 5).

`--server-one` through `--server-seven` (both themes) are unchanged by Feature 021 and stay out of scope for any future token pass without a separate decision — they identify which server a table/shift belongs to on the live floor, and must stay pairwise distinguishable by hue.

There are no separate `--warnSoft`/`--warnLine`/`--dangerSoft`/`--dangerLine` tokens. Soft, tinted urgency backgrounds (the countdown pill's warn/danger states, the Attendance `Auto-closed`/`Open shift` badges) are the same `--warn`/`--destructive` colors at Tailwind's own opacity modifiers — `bg-warn/15 border-warn/30`, `bg-destructive/15 border-destructive/30` — the same convention `Badge`'s tones and `Button`'s `outline` variant already used before Feature 021.

Use Geist Sans for product text and Geist Mono for times, table labels, counts, and identifiers — always paired with `tabular-nums` on anything that ticks or updates in place (the countdown pill, attendance card-ledger hours) so digits never jitter width. Main text is at least 16 px; operational labels are at least 14 px. Use a compact density on desktop and comfortable density on touch surfaces.

### Fonts (V2.0.16 Phase 3)

Geist Sans and Geist Mono are self-hosted variable WOFF2 files in `src/app/fonts/` (SIL OFL 1.1; the license is beside them in `OFL-LICENSE.txt`) loaded with `next/font/local` in `src/app/layout.tsx`, which exposes `--font-geist-sans` and `--font-geist-mono`. `globals.css` builds `--font-sans` / `--font-mono` from them with Inter / system fallbacks. No third-party font request is made. Before this phase the CSS named Geist but never loaded it, so the fallback face was what users saw.

## Shared primitives (V2.0.16 Phase 3)

All in `src/components/ui/`, native-element based, no new dependency. Later packages consume these instead of writing module-local versions.

| Primitive                                       | File                                | Notes                                                                                             |
| ----------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| Button, Input, Select, Card, Badge, Label       | `button.tsx` ...                    | Restyled to the token set; Button gained `destructive`; `sm` keeps a 44px hit area                |
| Dialog                                          | `dialog.tsx`                        | Native `<dialog>`; added `initialFocus` (safe choice) and `busy` (blocks Escape, backdrop, Close) |
| Sheet (drawer / bottom sheet)                   | `sheet.tsx`                         | Same native behaviour as Dialog via `use-native-dialog.ts`                                        |
| ConfirmDialog                                   | `confirm-dialog.tsx`                | Focus lands on Cancel; pending confirm blocks every dismissal and double submit; errors announced |
| Popover, Menu                                   | `popover.tsx`, `menu.tsx`           | Non-modal; Escape and outside press close; Menu is the WAI-ARIA menu button with disabled reasons |
| SegmentedControl, ViewSwitcher, Tabs, TabPanel  | `segmented-control.tsx`, `tabs.tsx` | Radiogroup / tablist semantics, arrow keys, roving tabindex                                       |
| Toolbar                                         | `toolbar.tsx`                       | `role="toolbar"` with required label                                                              |
| Table                                           | `table.tsx`                         | Caption required, `scope="col"`, tabular numerals, focusable scroll region                        |
| Skeleton, LoadingRegion, EmptyState, ErrorState | `skeleton.tsx` ...                  | One loading announcement; error state is `role="alert"` with a bounded retry                      |
| NumericKeypad                                   | `numeric-keypad.tsx`                | Extracted from sign-in with identical markup; `leftKey="clear"` is the approved Option B layout   |

### Print foundation

`src/components/print/report-layout.ts` is the frozen layout CONTRACT shared by the report renderers (4C) and the Print Management screens (4F): `ReportTemplateDefinition`, `ReportLayoutRequest`, `resolveReportLayout` and `pageRuleCss`. **A field a template marks `required` can never be hidden by any request**; that is enforced in this pure function so it holds at the point documents are produced. It has no storage and no UI. `report-table.tsx` and the `.report-table` styles give report tables tabular numerals; pagination behaviour stays in the `.report-document` print rules.

## Component mapping

| Need                           | Component                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------- |
| App navigation                 | Two-row header desktop (see below), fixed bottom dock + slide-up sheet mobile |
| Day/week/month switch          | `Tabs`                                                                        |
| Staff and shift browse         | `Table` with responsive cards on narrow screens                               |
| Shift editor                   | `Sheet` for quick edits, full page for complex recurrence                     |
| Server/table picker            | `Command` + `Popover`                                                         |
| Publish/rebalance confirmation | `AlertDialog`                                                                 |
| Context actions                | `DropdownMenu`                                                                |
| Active/paused/closing state    | Text + icon + `Badge`; never color alone                                      |
| Loading/empty/error            | `Skeleton`, `Empty`, and `Alert`                                              |
| Feedback                       | `Sonner` toast plus persistent inline status for critical actions             |

## Core layouts

### Weekly manager roster

- Sticky date row; staff rows; shifts as compact blocks.
- Conflict count remains visible near Publish.
- Keyboard users can create, move, and edit a shift without drag/drop.
- Month view summarizes coverage and links into a day; it is not a squeezed week grid.

### Live host stand

- Left/top: floor plan and table status.
- Right/bottom: next-server queue and current party action.
- Primary `Seat party` action is always visible without scrolling at common tablet sizes.
- Concurrent-update notices identify what changed and refresh the recommendation.

### Server mobile

- Today's shift and section occupy the first viewport.
- The week schedule is a vertical list; no tiny calendar cells.

### Application shell (Feature 021)

`src/components/restaurant-operations-app.tsx` renders two structurally separate headers — a desktop one and a mobile one — swapped by responsive Tailwind classes (`lg:hidden` / `hidden lg:...`) rather than conditional rendering, both mounted at once. Anything shared client state between them (the avatar panel's open/closed flag) needs a dismiss check against _both_ DOM occurrences, not just one — see the `useDismissOnOutsideOrEscape` doc comment in that file.

**Desktop, row 1**: brand (left) — centered `CountdownPill` — avatar pill (right), which opens a floating quick-settings panel (Appearance switch, shift-hours summary, today's store hours, Change passcode, Store hours link, More options → the existing `HoursDialog`, Sign out). Non-modal: dismisses on outside pointerdown or Escape, no focus trap or backdrop (unlike this app's actual modal dialogs).

**Desktop, row 2**: primary tabs (Schedule, Table Allocation, Tip Split — bottom-accent border when active) — vertical divider — secondary tabs (Team if manager, Attendance, Payroll if not demo mode; regular staff access their own self-payroll view) — Settings button on the far right. The application defaults directly to **Table Allocation** (`"allocation"`) upon authentication so floor and seating operations are immediately active.

**Countdown pill urgency tiers** (`countdownTier()` in `restaurant-operations-app.tsx`, driven by `useRestaurantClock`'s `remainingSeconds`):

| Tier   | Condition          | Pill                                      | Digits             | Label         |
| ------ | ------------------ | ----------------------------------------- | ------------------ | ------------- |
| Normal | `> 60m` remaining  | `bg-surface border-border`                | `text-primary`     | "Day ends in" |
| Warn   | `<= 60m` remaining | `bg-warn/15 border-warn/30`               | `text-warn`        | "Day ends in" |
| Danger | `<= 15m` remaining | `bg-destructive/15 border-destructive/30` | `text-destructive` | "Closing"     |

The label swap (not just the color) is deliberate — urgency has to read without distinguishing amber from red. Digits are always `font-mono tabular-nums`.

**Mobile**: a separate stacked header (brand, change-passcode icon, avatar chip that opens its own smaller panel — Appearance, Settings, Sign out — sharing `showAvatarPanel` state with the desktop panel), then a compact `CountdownPill`. Below the page content, a fixed 3-button bottom dock (`Allocation`, `Tip Split`, `More`) — all `min-h-11`+ touch targets. `More` opens a slide-up sheet (`role="dialog"`, dismissed the same outside-pointerdown-or-Escape way) listing Schedule, the secondary tabs (including Payroll for regular staff in real mode), Settings, an `AppearanceSwitch`, Change passcode, and Sign out.

### Option 1k Payroll Layout (Feature 030)

- **3 Executive KPI Cards**:
  - `Overall balance owed`: Displayed in a primary accent container (`bg-primary/10 border-primary/30 text-primary`) with large numbers (`text-3xl font-bold font-mono`).
  - `This month`: Liability for active calendar month with count of draft/open periods.
  - `Last month`: Prior month outstanding liability.
- **Top Toolbar**: Immediate actions ("Pay rates" navigating to Settings > Pay Rates, and "Generate period" toggling the creation drawer).
- **2-Column Operational Grid (`1fr 360px` on desktop, stacked on mobile)**:
  - Left column ("Balances by person and month"): Accordion grouped by person. Each header features an employee initial avatar with deterministic hue assignment (`bg-primary/20 text-primary`, `bg-sky-500/20 text-sky-400`, etc.), role & rate subtitle, open month count, and personal balance. Expanded sub-table shows individual monthly periods, hours, gross pay, payments recorded, balance owed, status badge, and an inline "Ledger" button.
  - Right column ("Balance per person"): Compact sidebar listing all staff with open balances, open months, an overall liability highlight box, and month visibility callout.
- **Period Status Badges**:
  - `Draft`: Tone `accent` (amber/primary subtle border) — draft period.
  - `Locked`: Tone `neutral` (muted slate border) — approved/locked period.
  - `Part-paid`: Tone `warn` (amber badge) — `balanceCents > 0 && balanceCents < grossCents`.
  - `Paid`: Tone `ok` (emerald badge) — settled in full.

### Corporate Print Letterhead & Timesheet Templates (Feature 030, corrected by its own bug-fix pass, redesigned in Feature 031, canonical logo in Feature 032)

The version below is what actually ships, after a bug-fix pass on
Feature 030 found and corrected the original implementation's raster
logo, missing dynamic filename, and a real print-isolation duplicate-
page bug (root cause: `visibility:hidden` + `position:absolute`,
which still occupies layout space and is a known Chrome print-
pagination duplication class -- see
`docs/features/030-combined-timesheet-payroll-statement.md`'s own "Bug
Fix Pass" section for the full record), then again redesigned in
Feature 031 to match a reference layout exactly and to support
batch-printing every employee's statement in one document (see
`docs/features/031-universal-letterhead-and-batch-statements.md`).

- **Letterhead Branding** (`src/components/print/report-letterhead.tsx`,
  one shared `<ReportLetterhead>` component for every print surface --
  Attendance timesheet, Payroll statement, Combined statement):
  - Header row: an **embedded inline SVG crest** (never an external
    `<img>` -- network-dependent images fail outright offline or
    against an unreachable/hotlink-blocked host; an inline SVG always
    renders and stays fully vector/crisp at any print DPI) next to the
    short `<h1>` "The Monk's" and the document's `reportTitle` (e.g.
    "Monthly Employee Timesheet"), left-aligned. The full "The Monk's
    Indian Fusion - Webster" / "Webster, New York" / "monkswebster.com"
    contact block is right-aligned plain text (not a heading role).
    The crest is the canonical "The Monk's" logo as of Feature 032
    (`public/brand/the-monks-logo.svg`, 167 paths) -- Feature 031
    shipped with an original hand-authored placeholder mark since no
    real brand asset existed in the repo at the time; see
    `docs/features/032-canonical-monks-logo.md`.
  - Meta row: an "Employee" label above `employeeName` (`employeeRole`)
    on the left -- entirely omitted (not just blank) when `employeeName`
    is not passed, for an all-staff summary table with no single
    employee to name -- and a "Pay Period" label above `periodName` on
    the right.
  - `break-inside-avoid` on the outer wrapper keeps the whole banner on
    one side of a page break rather than splitting mid-block.
  - No "Generated" timestamp anywhere in the redesigned layout (dropped
    in Feature 031 to match the reference document exactly).
- **Hidden-Line Print Tables** (`.print-timesheet-table` in
  `src/app/globals.css`):
  ```css
  .print-timesheet-table {
    width: 100%;
    border-collapse: collapse;
  }
  .print-timesheet-table th,
  .print-timesheet-table td {
    border-bottom: 1px solid #e5e7eb;
    padding: 6px 10px;
    color: #1f2937;
    font-size: 10.5pt;
    text-align: left;
  }
  .print-timesheet-table th {
    font-size: 8pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #6b7280;
  }
  ```
  Applied to every printed table across all three surfaces. Combined
  with a blanket `user-select: text` under `@media print`, this
  guarantees fully selectable/copiable, high-contrast (black-on-white)
  text in the printed/PDF output -- never a flattened image.
- **Print Isolation** (`@media print` block in `globals.css`): the
  print root of each surface is `hidden print:block` (Tailwind) --
  simply absent from layout outside print, never a
  `visibility:hidden`/`position:absolute` trick. Every on-screen-only
  chrome element (app `header`/`nav`, every `button`, dialog overlays
  via `.no-print`/`print:hidden`) is hidden the same way. A dialog's
  own screen-only size/scroll clamps (`max-h-[92vh]`, `overflow-hidden`)
  are explicitly reset with `print:max-h-none print:overflow-visible`
  etc. so the full content prints, not just what's scrolled into view.
- **Print Pagination**: one page per employee via the shared
  `.print-page-break` class (`globals.css`):
  ```css
  .print-page-break {
    page-break-after: always;
    break-after: page;
  }
  .print-page-break:last-child {
    page-break-after: avoid;
    break-after: avoid;
  }
  ```
- **Verification Signature Blocks**: official sign-off blocks at the
  base of every printed timesheet and statement: "Employee Signature"
  and "Authorized Manager Signature" with signature rules and date
  lines.
- **Dynamic PDF Filename** (`src/lib/print-utils.ts`):
  `triggerPrintWithFilename(suggestedTitle)` sets `document.title` to
  the report's specific filename before calling `window.print()`
  (browsers offer the current tab title as the default Save-as-PDF
  filename), then restores the original title on the `afterprint`
  event (with a fallback timeout for browsers that suppress it). A
  short internal `setTimeout` before `window.print()` guarantees the
  title write has actually committed before the print dialog reads it.
  Five naming conventions, deliberately using different capitalization
  from each other where specified (not a typo to unify):
  - Attendance roster: `"Staff attendance Report <Mon> <Year>"`
  - Attendance single: `"<Name> Attendance Report <Mon> <Year>"`
  - Payroll roster: `"Staff Payroll Report <Mon> <Year>"` (or `"...All
Open Months"`)
  - Payroll single: `"<Name> Payroll Report <Mon> <Year>"` (or `"...All
Open Months"`)
  - Combined statement: `"<Name> Monthly Report <Mon> <Year>"`

### Dark Mode Form Controls

- Native `<select>` and `<option>` elements apply explicit popover tokens:
  `bg-popover text-popover-foreground border-border [&>option]:bg-popover [&>option]:text-popover-foreground`
  This ensures native select dropdown popovers render legible light text on dark backgrounds across all browsers and operating systems in dark mode.

## Motion

Framer Motion is installed, but motion is earned:

- 150–220 ms transitions for queue reordering, sheet entry, and successful seating confirmation.
- Use opacity and transform; avoid animating layout properties that cause jank.
- Interruptible interactions must settle naturally.
- Respect `prefers-reduced-motion` and preserve state clarity with no animation.
- Never animate critical error text away before it can be read.

## Accessibility and busy-room constraints

- Minimum 44 px touch target; 8 px minimum gap between adjacent destructive/primary actions.
- Focus is visible against every surface.
- Avoid hover-only controls.
- Use live regions for non-disruptive rotation updates, not for every realtime row change.
- Confirm destructive actions; make undo available for reversible operational mistakes.
- Show timestamps and actor names for externally caused changes.

## Figma contract

Working design file: [ServiceFlow Restaurant Operations](https://www.figma.com/design/HRKjwMUVTYp65itZftkIql)

The implementation is the current source for responsive behavior. Captured manager and server frames should remain in this file alongside any future component library.

Create one Figma library page for foundations and one for components. Name variables to match CSS semantic tokens, not raw colors. Map Figma components to code with Code Connect after the first real components exist.

Before implementing a Figma frame:

1. Read variables, component names, variants, auto-layout, and responsive intent through Figma MCP.
2. Map each element to an existing shadcn or product component.
3. List true gaps; do not regenerate existing primitives.
4. Export only needed assets and preserve source links in the feature spec.
5. Verify at desktop, tablet landscape, and mobile widths.

The connected Figma integration is design context, not a source of application truth. Domain behavior and permissions remain in the PRD and schema.
