/**
 * V2.0.16 F1 -- the optional floor descriptor (`locations.floor_descriptor`).
 *
 * It refines what table coordinates cannot say: the wall outline, counters and
 * the form of each table (booth, two-top, four-top, stool, table). Coordinates
 * are the same isotropic units as `dining_tables.position_x/y`. NULL or
 * anything invalid means "derive the room from coordinates", exactly as
 * before, so a location without a descriptor renders unchanged.
 *
 * This validator mirrors `private.floor_descriptor_valid` in the database; the
 * database is the authority, this only keeps a hand-edited value from ever
 * reaching the renderer.
 */

export type FloorForm = "booth" | "two_top" | "four_top" | "stool" | "table";

export const FLOOR_FORMS: readonly FloorForm[] = [
  "booth",
  "two_top",
  "four_top",
  "stool",
  "table",
];

export type FloorDescriptor = {
  version: 1;
  outline?: { x: number; y: number }[];
  counters?: { x: number; y: number; w: number; h: number }[];
  tableForms?: Record<string, FloorForm>;
};

const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

function onlyKeys(o: object, keys: readonly string[]) {
  return Object.keys(o).every((k) => keys.includes(k));
}

export function parseFloorDescriptor(raw: unknown): FloorDescriptor | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw))
    return null;
  const d = raw as Record<string, unknown>;
  if (d.version !== 1) return null;
  if (!onlyKeys(d, ["version", "outline", "counters", "tableForms"]))
    return null;
  const out: FloorDescriptor = { version: 1 };

  if (d.outline !== undefined) {
    if (!Array.isArray(d.outline)) return null;
    if (d.outline.length < 3 || d.outline.length > 64) return null;
    const points: { x: number; y: number }[] = [];
    for (const p of d.outline) {
      if (!p || typeof p !== "object" || !onlyKeys(p, ["x", "y"])) return null;
      const { x, y } = p as { x: unknown; y: unknown };
      if (!isNum(x) || !isNum(y)) return null;
      if (x < -50 || x > 250 || y < -50 || y > 250) return null;
      points.push({ x, y });
    }
    out.outline = points;
  }

  if (d.counters !== undefined) {
    if (!Array.isArray(d.counters) || d.counters.length > 8) return null;
    const counters: NonNullable<FloorDescriptor["counters"]> = [];
    for (const c of d.counters) {
      if (!c || typeof c !== "object" || !onlyKeys(c, ["x", "y", "w", "h"]))
        return null;
      const { x, y, w, h } = c as Record<string, unknown>;
      if (!isNum(x) || !isNum(y) || !isNum(w) || !isNum(h)) return null;
      if (x < -50 || x > 250 || y < -50 || y > 250) return null;
      if (w <= 0 || w > 250 || h <= 0 || h > 250) return null;
      counters.push({ x, y, w, h });
    }
    out.counters = counters;
  }

  if (d.tableForms !== undefined) {
    const forms = d.tableForms;
    if (!forms || typeof forms !== "object" || Array.isArray(forms))
      return null;
    const entries = Object.entries(forms as Record<string, unknown>);
    if (entries.length > 200) return null;
    const tableForms: Record<string, FloorForm> = {};
    for (const [label, form] of entries) {
      if (label.length < 1 || label.length > 40) return null;
      if (!FLOOR_FORMS.includes(form as FloorForm)) return null;
      tableForms[label] = form as FloorForm;
    }
    out.tableForms = tableForms;
  }
  return out;
}

/**
 * Demo mode only: the synthetic demo floor (DEMO_FLOOR_LAYOUT) drawn with a
 * descriptor, so the demo and the tests show the L-shaped room with booths and
 * a bar. Kept equal to supabase/data-ops/v2-0-16-monks-floor/descriptor.json by
 * a test. Hosted locations never read this; they read their own column.
 */
export const DEMO_FLOOR_DESCRIPTOR: FloorDescriptor = {
  version: 1,
  outline: [
    {
      x: 0,
      y: 0,
    },
    {
      x: 63,
      y: 0,
    },
    {
      x: 63,
      y: 45,
    },
    {
      x: 21,
      y: 45,
    },
    {
      x: 21,
      y: 100,
    },
    {
      x: 0,
      y: 100,
    },
  ],
  counters: [
    {
      x: 14.6,
      y: 53.6,
      w: 3.2,
      h: 35.8,
    },
  ],
  tableForms: {
    T15: "booth",
    T16: "booth",
    T17: "booth",
    T18: "booth",
    T19: "booth",
    T14: "four_top",
    T13: "four_top",
    T12: "four_top",
    T11: "four_top",
    T10: "four_top",
    T9: "four_top",
    T6: "booth",
    T7: "booth",
    T8: "booth",
    T5: "booth",
    T4: "booth",
    T3: "booth",
    T2: "booth",
    T1: "booth",
    B1: "stool",
    B2: "stool",
    B3: "stool",
    B4: "stool",
    B5: "stool",
    B6: "stool",
    B7: "stool",
    B8: "stool",
  },
};
