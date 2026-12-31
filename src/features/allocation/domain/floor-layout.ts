/**
 * The canonical physical floor layout for demo mode and as the reference
 * shape a real organization's own `dining_tables` rows are expected to
 * roughly follow (their real `position_x`/`position_y` are authoritative
 * in real mode -- this file only matters there as documentation of the
 * approved arrangement). Coordinates are percentages of the map's own
 * bounding box (0-100), not pixels -- see
 * docs/design/table-rotation/reference/floor-layout-reference.png for the
 * physical reference this was digitized from.
 *
 * Table Rotation Multi-View, IMPLEMENTATION_CONTRACT.md section 16.
 */
export type FloorResourceType = "table" | "bar_seat";

export type FloorLayoutEntry = {
  /**
   * The canonical `dining_tables.id` of this physical table. Present in real
   * mode (every view resolves a table through this one registry); demo mode's
   * static layout has no database row, so it is absent there.
   */
  diningTableId?: number;
  label: string;
  x: number;
  y: number;
  resourceType: FloorResourceType;
};

/**
 * One active row of the location's `dining_tables` registry, whether or not
 * it has a position on the floor map. `x`/`y` are null for an unpositioned
 * ("off-map") table: it is still a real physical table (it has an id, the
 * ledger can hold a claim on it), it just has nowhere to draw. Demo mode's
 * static layout has no database rows, so `diningTableId` is absent there.
 */
export type RegistryTable = {
  diningTableId?: number;
  label: string;
  x: number | null;
  y: number | null;
  resourceType: FloorResourceType;
};

/**
 * Demo layout: the approved L-shaped room (floor-layout-reference.png) in the
 * isotropic coordinate convention: x and y are in the same unit (percent of the
 * room's longer side), so the shape is drawn undistorted. T15-T19 top booths,
 * T9-T14 two-tops, T6-T8 lower centre, T1-T5 along the left wall, and the
 * vertical bar B1-B8 in the narrow wing. Real locations use their own stored
 * coordinates; this array is demo data and the local rehearsal fixture only.
 */
export const DEMO_FLOOR_LAYOUT: FloorLayoutEntry[] = [
  { label: "T15", x: 13.194, y: 8.075, resourceType: "table" },
  { label: "T16", x: 23.792, y: 8.075, resourceType: "table" },
  { label: "T17", x: 34.319, y: 8.075, resourceType: "table" },
  { label: "T18", x: 44.773, y: 8.075, resourceType: "table" },
  { label: "T19", x: 55.227, y: 8.075, resourceType: "table" },
  { label: "T14", x: 11.752, y: 23.216, resourceType: "table" },
  { label: "T13", x: 20.764, y: 23.216, resourceType: "table" },
  { label: "T12", x: 29.704, y: 23.216, resourceType: "table" },
  { label: "T11", x: 38.572, y: 23.216, resourceType: "table" },
  { label: "T10", x: 47.513, y: 23.216, resourceType: "table" },
  { label: "T9", x: 56.525, y: 23.216, resourceType: "table" },
  { label: "T6", x: 29.128, y: 36.77, resourceType: "table" },
  { label: "T7", x: 38.789, y: 36.77, resourceType: "table" },
  { label: "T8", x: 48.45, y: 36.77, resourceType: "table" },
  { label: "T5", x: 5.984, y: 48.45, resourceType: "table" },
  { label: "T4", x: 5.984, y: 60.346, resourceType: "table" },
  { label: "T3", x: 5.984, y: 71.882, resourceType: "table" },
  { label: "T2", x: 5.984, y: 83.057, resourceType: "table" },
  { label: "T1", x: 5.984, y: 92.934, resourceType: "table" },
  { label: "B1", x: 12.112, y: 55.804, resourceType: "bar_seat" },
  { label: "B2", x: 12.112, y: 60.13, resourceType: "bar_seat" },
  { label: "B3", x: 12.112, y: 64.456, resourceType: "bar_seat" },
  { label: "B4", x: 12.112, y: 68.782, resourceType: "bar_seat" },
  { label: "B5", x: 12.112, y: 73.396, resourceType: "bar_seat" },
  { label: "B6", x: 12.112, y: 78.01, resourceType: "bar_seat" },
  { label: "B7", x: 12.112, y: 82.552, resourceType: "bar_seat" },
  { label: "B8", x: 12.112, y: 87.239, resourceType: "bar_seat" },
];

/**
 * Combined-table syntax parsing, shared between the client (Floor/Picker
 * selection -> label string) and documented for parity with the
 * server-side trigger that does the equivalent resolution
 * (private.sync_table_occupancy in
 * supabase/migrations/20260919120000_table_rotation_multi_view_foundation.sql).
 * Existing production syntax (docs/features/003-table-allocation.md):
 * "12 + 13", not a new one.
 */
export function combinedTableLabel(labels: string[]): string {
  return labels.join(" + ");
}

export function parseCombinedTableLabel(label: string): string[] {
  return label
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Floor ownership visual follow-up: two-letter initials derived from a
 * server's existing display name -- no separate manual initials field.
 * "Mia Chen" -> "MC" (first + last), a single-word name -> its own
 * first two letters ("Mia" -> "MI"). Shared by TableMap (assigned-table
 * tiles) and Floor's server legend so both read from the same rule.
 */
export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export type FloorOccupant = {
  columnId: string;
  name: string;
  color: string;
  // The round the occupying entry actually lives in -- callers that need
  // to unassign/transfer it (clear-cell, re-assign) need this to target
  // the right cell, not just the table label.
  roundId: string;
  // #109 U3: every physical table in the SAME logical assignment as this one
  // ("T1 + T2" -> ["T1", "T2"]), this table included. Length > 1 means a
  // combined assignment: Transfer / End / Unassign act on all of them.
  assignmentTables: string[];
};

export type ResolvedFloorTable = FloorLayoutEntry & {
  occupiedBy: FloorOccupant | null;
};

/**
 * For each physical table label, the column whose *current* (already-clears-
 * applied) ACTIVE cell most recently recorded that label, scanning rounds in
 * sequence order so a later round's value wins over an earlier one for the
 * same label.
 *
 * Identity here is the label EXACTLY as the board stored it -- the registry
 * is unique per (location, label), so within one location an exact label is
 * one physical table. There is no trimming beyond the combined-label split,
 * no case folding and no "T"/"Table" prefix handling: `1` and `T1` are
 * different tables (or, for `1`, no registered table at all).
 *
 * This is a display convenience only. The actual double-booking guarantee is
 * enforced authoritatively, transactionally, at write time by the database
 * (private.sync_table_occupancy against public.section_assignments, and the
 * explicit conflict check in public.board_assign), independent of what this
 * function shows.
 *
 * Upgrade 1.1: only a cell whose status is "active" ever counts as
 * occupying a physical table. An "ended" cell keeps its tableLabel for
 * history but the table itself is available again; a "skipped" cell has
 * no tableLabel at all.
 */
export function resolveOccupancyByLabel(
  board: {
    rounds: {
      id: string;
      cells: {
        columnId: string;
        tableLabel: string | null;
        status?: "empty" | "active" | "ended" | "skipped";
      }[];
    }[];
  },
  team: { id: string; name: string; color: string }[],
): Map<string, FloorOccupant> {
  const memberById = new Map(team.map((member) => [member.id, member]));
  const out = new Map<string, FloorOccupant>();

  for (const round of board.rounds) {
    for (const cell of round.cells) {
      if (!cell.tableLabel) continue;
      // status is optional only for callers that predate Upgrade 1.1's
      // schema; treat a missing status as active (its only prior meaning).
      if (cell.status && cell.status !== "active") continue;
      const member = memberById.get(cell.columnId);
      if (!member) continue;
      const assignmentTables = parseCombinedTableLabel(cell.tableLabel);
      for (const part of assignmentTables) {
        out.set(part, {
          columnId: cell.columnId,
          roundId: round.id,
          assignmentTables,
          name: member.name,
          color: member.color,
        });
      }
    }
  }
  return out;
}

/**
 * Client-side occupancy derivation for the Floor/Picker map, shared by demo
 * and real mode. See `resolveOccupancyByLabel` for the identity and
 * ownership rules.
 */
export function resolveFloorTables(
  layout: FloorLayoutEntry[],
  board: Parameters<typeof resolveOccupancyByLabel>[0],
  team: { id: string; name: string; color: string }[],
): ResolvedFloorTable[] {
  const occupancy = resolveOccupancyByLabel(board, team);
  return layout.map((entry) => ({
    ...entry,
    occupiedBy: occupancy.get(entry.label) ?? null,
  }));
}
