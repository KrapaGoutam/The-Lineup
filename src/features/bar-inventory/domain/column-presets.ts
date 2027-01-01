import type { ColumnLayout } from "./saved-views";

/**
 * Inventory column presets (V2.0.16 Phase 4E). These are client-side constants:
 * a preset only produces a `{ hidden, order }` layout for the existing column
 * layout state (localStorage + saved views). Nothing here is persisted, and no
 * preset can hide a pinned column.
 */
export type ColumnPreset = {
  id: string;
  label: string;
  /** Columns that stay visible, in display order. Others are hidden. */
  show: readonly string[];
};

/** The compact standard Inventory: what the approved design shows by default. */
export const INVENTORY_DEFAULT_SHOWN: readonly string[] = [
  "category",
  "unit",
  "onHand",
  "backup",
  "total",
  "cutoff",
  "dateAlert",
  "status",
];

export const INVENTORY_COLUMN_PRESETS: readonly ColumnPreset[] = [
  {
    id: "default",
    label: "Default Inventory",
    show: INVENTORY_DEFAULT_SHOWN,
  },
  {
    id: "quick",
    label: "Quick stock",
    show: ["unit", "onHand", "backup", "total", "status"],
  },
  {
    id: "ordering",
    label: "Ordering",
    show: [
      "vendor",
      "category",
      "unit",
      "total",
      "cutoff",
      "warning",
      "par",
      "suggested",
      "status",
    ],
  },
  {
    id: "dates",
    label: "Dates and freshness",
    show: [
      "category",
      "unit",
      "total",
      "manufacture",
      "expiration",
      "dateAlert",
      "freshness",
      "expirationDays",
      "status",
    ],
  },
  { id: "detailed", label: "Detailed", show: [] },
];

/** Columns pinned to the start: checkbox then product name. Never hideable. */
export const PINNED_COLUMN_IDS: readonly string[] = ["selection", "name"];

/**
 * The layout a preset produces for `allIds`. `detailed` (empty `show`) shows
 * every column in its natural order. Pinned columns always lead and stay
 * visible; unknown preset ids are ignored.
 */
export function layoutFromPreset(
  preset: ColumnPreset,
  allIds: readonly string[],
  pinned: readonly string[] = PINNED_COLUMN_IDS,
): ColumnLayout {
  const known = new Set(allIds);
  const pinnedIds = pinned.filter((id) => known.has(id));
  const rest = allIds.filter((id) => !pinnedIds.includes(id));
  if (preset.show.length === 0) {
    return { hidden: [], order: [...pinnedIds, ...rest] };
  }
  const shown = preset.show.filter(
    (id) => known.has(id) && !pinnedIds.includes(id),
  );
  const hiddenIds = rest.filter((id) => !shown.includes(id));
  return {
    hidden: hiddenIds,
    order: [...pinnedIds, ...shown, ...hiddenIds],
  };
}

/** The standard layout: the default preset over the table's own columns. */
export function defaultInventoryLayout(
  allIds: readonly string[],
): ColumnLayout {
  return layoutFromPreset(INVENTORY_COLUMN_PRESETS[0], allIds);
}

/** Pinned columns first, then the remaining order unchanged. */
export function pinFirst(
  order: readonly string[],
  pinned: readonly string[] = PINNED_COLUMN_IDS,
): string[] {
  const lead = pinned.filter((id) => order.includes(id));
  return [...lead, ...order.filter((id) => !lead.includes(id))];
}

/** Moves one item up or down inside `order`, never crossing a pinned column. */
export function moveColumn(
  order: readonly string[],
  id: string,
  direction: -1 | 1,
  pinned: readonly string[] = PINNED_COLUMN_IDS,
): string[] {
  const next = [...order];
  const from = next.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= next.length) return next;
  if (pinned.includes(id) || pinned.includes(next[to])) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** True when both layouts hide the same columns in the same order. */
export function sameLayout(a: ColumnLayout, b: ColumnLayout): boolean {
  return (
    a.order.length === b.order.length &&
    a.order.every((id, i) => id === b.order[i]) &&
    a.hidden.length === b.hidden.length &&
    [...a.hidden].sort().join("|") === [...b.hidden].sort().join("|")
  );
}
