# V2.0.16 Phase 4A - Operations Command Center and Professional Host Stand

Status: implemented on `feature/v2-0-16-p4a-dashboard-allocation`, one consolidated PR into `feature/v2-0-16-revamp`. Not merged. V2.0.16 is not released. Hosted DEV and Production acceptance are not done.

## What changed

- **Dashboard (Operations Command Center)**: the existing `DashboardModule` re-composed (cards in a left grid, a right column with a Low Stock-derived "Needs attention" block and the quick actions). Same four cards, data, module-off and Unavailable states, quick-action eligibility, Updated clock and Refresh. "Needs attention" uses only the existing Low Stock card (critical, low); it is hidden when nothing is low, unavailable, or Bar Inventory is not openable for the viewer, and the card no longer repeats the same breakdown. No new reader, metric or analytics.
- **Generic floor renderer**: `domain/floor-geometry.ts` derives the drawn room from table coordinates and `resourceType` only (isotropic coordinates, derived frame aspect, room silhouette, vertical or horizontal bar counter, display-only 90 degree turn, tile sizes from neighbour distances). It never reads a label, organization or location. The Monk's label-keyed hacks (`isMonksReferenceLayout`, `adjustMonksAisleCoordinates`, the walkway band, `fitFloorTables`) and the tests that pinned them were removed. `DEMO_FLOOR_LAYOUT` now holds the approved L-shaped coordinates (isotropic convention).
- **Host Stand**: a visible Allocation view bar (Combined default, Grid, Floor; Dashboard as a quiet secondary control; Picker and Servers under "Other views"); the six view states and their screen-reader tabs are unchanged. A contextual action tray replaces the docked panel in Split and Floor Focus (floats over the floor on large screens on the side away from the selected table; a sheet above the bottom nav on small screens). A floor "Turn" control. An "End & assign" shortcut for an occupied table.
- **End & assign**: `claim.endAndAssignNow` sends the SAME single atomic `board_assign` (`confirmTransfer` + `endWholeAssignment`) the decision dialog sends, only for a table held by exactly one other server whose assignment is that one table; every other case (free, same server, repeat, combined holder) takes the existing path/dialog. The tray closes once the table's action is consumed and ignores a second activation while a write is in flight (a double-click test caught a re-submission with a re-defaulted server).

## Not changed (frozen)

`domain/rotation-board.ts`, `features/rotation/**`, `actions/allocation-actions.ts`, `data/**`, realtime hook, `table-conflict.ts`, `assignment-scope.ts`, dashboard model/readers/actions, all of `supabase/`, every `package*.json`. No migration, no schema field, no dependency, no hosted data change. No duration chips, no 35-minute cue (SD-01 stays shelved). `assigned_at` semantics unchanged.

## Known limits

- The room silhouette and bar counter are derived from table positions: an honest approximation, not exact walls, booths or chairs (that needs a layout descriptor, a schema change, which needs separate approval, D-FL-2).
- Stool tiles can be under 44 px on cramped maps; Grid, the table list and the Table picker are the accessible equivalents.
- Existing locations keep their stored (legacy) coordinates until a separate, approved, location-scoped data correction; they render apart and complete but the old demo bar row stays a row.
- The standalone Grid and Floor views keep their existing (scrolling) page layouts; Combined is the one-screen workstation.
- "Turn" is a per-visit display choice (not persisted per device).
