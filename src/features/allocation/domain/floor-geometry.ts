/**
 * Generic, data-driven floor geometry (V2.0.16 Phase 4A, decision D-FL-1).
 *
 * Input: the location's own table coordinates (`position_x` / `position_y`),
 * the only geometry the database stores. Output: a display frame, display
 * points, a room silhouette and (when the data shows one) a bar counter.
 *
 * Rules this module keeps on purpose:
 *  - It never reads a label, organization or location. Everything is derived
 *    from coordinates and `resourceType`, so a renamed table or a different
 *    restaurant renders by the same rules.
 *  - Coordinates are isotropic: one unit is the same distance on both axes
 *    (a "percent of the room's longer side"). The frame aspect comes from the
 *    extent of the tables plus a margin, so an L-shaped room is drawn as an L
 *    and not stretched into the container.
 *  - Display rotation never changes stored coordinates; it is applied to the
 *    returned points only.
 *  - The silhouette and counter are an honest approximation derived from
 *    table positions. They are not exact walls (no wall data exists).
 */
import type {
  FloorDescriptor,
  FloorForm,
} from "@/features/allocation/domain/floor-descriptor";
import type { FloorResourceType } from "@/features/allocation/domain/floor-layout";

export type FloorGeometryInput = {
  label: string;
  x: number;
  y: number;
  resourceType: FloorResourceType;
};

export type FloorRect = { x: number; y: number; w: number; h: number };

export type FloorGeometry = {
  /** Displayed frame width / height (after rotation). */
  aspect: number;
  rotated: boolean;
  /** label -> centre, as percent of the displayed frame. */
  points: Map<string, { x: number; y: number }>;
  /** Room silhouette as rectangles, percent of the displayed frame. */
  silhouette: FloorRect[];
  /** Bar counter rectangle, percent of the displayed frame; null when none is evident. */
  counter: FloorRect | null;
  /** Every counter (descriptor counters, or the derived one), percent of the displayed frame. */
  counters: FloorRect[];
  /** Room wall polygon from a descriptor, percent of the displayed frame; null = use `silhouette`. */
  outline: { x: number; y: number }[] | null;
  /** label -> form, from a descriptor only (empty without one). */
  forms: Map<string, FloorForm>;
  /** Tile edge as percent of the displayed frame WIDTH, per resource type. */
  tileEdgePct: Record<FloorResourceType, number>;
};

export type FloorRotation = 0 | 90 | "auto";

/** Margin around the table extent, in isotropic units. */
const MARGIN = 6;
/** Tile edge as a share of the nearest-neighbour distance of that kind. */
const TILE_SHARE = 0.85;

function nearestNeighbour(
  points: readonly FloorGeometryInput[],
  index: number,
): number {
  let best = Number.POSITIVE_INFINITY;
  const a = points[index]!;
  for (let j = 0; j < points.length; j++) {
    if (j === index) continue;
    const b = points[j]!;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d > 0 && d < best) best = d;
  }
  return best;
}

/**
 * @param rotation 0 = as stored; 90 = turned 90 degrees clockwise (display
 *   only); "auto" = turn when the room is taller than wide and `landscape`
 *   says the box it will be drawn in is wider than tall.
 */
export function deriveFloorGeometry(
  tables: readonly FloorGeometryInput[],
  options: {
    rotation?: FloorRotation;
    landscape?: boolean;
    /** Optional per-location refinement; absent = derive from coordinates. */
    descriptor?: FloorDescriptor | null;
  } = {},
): FloorGeometry {
  const { rotation = 0, landscape = false } = options;
  const descriptor = options.descriptor ?? null;
  if (tables.length === 0) {
    return {
      aspect: 1,
      rotated: false,
      points: new Map(),
      silhouette: [],
      counter: null,
      counters: [],
      outline: null,
      forms: new Map(),
      tileEdgePct: { table: 10, bar_seat: 6 },
    };
  }

  const xs = tables.map((t) => t.x);
  const ys = tables.map((t) => t.y);
  // With a wall outline the room itself bounds the frame (small margin);
  // without one the tables do (larger margin).
  const frameMargin = descriptor?.outline ? 2 : MARGIN;
  const fx = [...xs];
  const fy = [...ys];
  for (const p of descriptor?.outline ?? []) {
    fx.push(p.x);
    fy.push(p.y);
  }
  const minX = Math.min(...fx) - frameMargin;
  const minY = Math.min(...fy) - frameMargin;
  const width = Math.max(...fx) + frameMargin - minX;
  const height = Math.max(...fy) + frameMargin - minY;

  const turn =
    rotation === 90 || (rotation === "auto" && landscape && height > width);
  // Frame size in isotropic units after the optional quarter turn.
  const fw = turn ? height : width;
  const fh = turn ? width : height;

  // Local (unrotated) unit position, then a 90-degree CW turn: x' = H - y, y' = x.
  const place = (x: number, y: number) => {
    const lx = x - minX;
    const ly = y - minY;
    return turn ? { x: height - ly, y: lx } : { x: lx, y: ly };
  };

  const points = new Map<string, { x: number; y: number }>();
  for (const t of tables) {
    const p = place(t.x, t.y);
    points.set(t.label, { x: (p.x / fw) * 100, y: (p.y / fh) * 100 });
  }

  // Tile edge per kind from that kind's own tightest neighbour distance.
  const edge: Record<FloorResourceType, number> = { table: 0, bar_seat: 0 };
  for (const kind of ["table", "bar_seat"] as const) {
    let tightest = Number.POSITIVE_INFINITY;
    tables.forEach((t, i) => {
      if (t.resourceType === kind) {
        tightest = Math.min(tightest, nearestNeighbour(tables, i));
      }
    });
    edge[kind] = Number.isFinite(tightest) ? tightest * TILE_SHARE : 0;
  }
  // A kind alone on the floor, or with no neighbours, borrows the other's size.
  const fallback = edge.table || edge.bar_seat || 8;
  const tileEdgePct = {
    table: ((edge.table || fallback) / fw) * 100,
    bar_seat: ((edge.bar_seat || edge.table || fallback) / fw) * 100,
  };

  // Silhouette: occupy a grid of cells around every table, merge each row's run
  // into one rectangle. Drawn filled with a bordered underlay it reads as one
  // room outline; the void of an L stays empty.
  const reach = Math.max(edge.table, edge.bar_seat, 4) * 0.75 + 2;
  const cell = reach;
  const cols = Math.ceil(fw / cell);
  const rows = Math.ceil(fh / cell);
  const filled: boolean[][] = Array.from({ length: rows }, () =>
    Array<boolean>(cols).fill(false),
  );
  for (const t of tables) {
    const p = place(t.x, t.y);
    const c0 = Math.max(0, Math.floor((p.x - reach) / cell));
    const c1 = Math.min(cols - 1, Math.floor((p.x + reach) / cell));
    const r0 = Math.max(0, Math.floor((p.y - reach) / cell));
    const r1 = Math.min(rows - 1, Math.floor((p.y + reach) / cell));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) filled[r]![c] = true;
    }
  }
  // Close small gaps (up to two cells) along rows and columns so the room reads as
  // one solid shape rather than islands around each table.
  const GAP = 2;
  const close = (line: boolean[]) => {
    // The frame edge counts as filled, so a thin strip between a table and the edge is room.
    const padded = [true, ...line, true];
    let last = 0;
    for (let i = 1; i < padded.length; i++) {
      if (!padded[i]) continue;
      if (i - last > 1 && i - last - 1 <= GAP) {
        for (let k = last + 1; k < i; k++) padded[k] = true;
      }
      last = i;
    }
    for (let i = 0; i < line.length; i++) line[i] = padded[i + 1]!;
  };
  for (let r = 0; r < rows; r++) close(filled[r]!);
  for (let c = 0; c < cols; c++) {
    const column = filled.map((row) => row[c]!);
    close(column);
    column.forEach((value, r) => (filled[r]![c] = value));
  }
  // One rectangle per run, merged downwards while the run is identical (no seams).
  const silhouette: FloorRect[] = [];
  const open = new Map<
    string,
    { start: number; end: number; row0: number; rows: number }
  >();
  for (let r = 0; r <= rows; r++) {
    const runs: { start: number; end: number }[] = [];
    if (r < rows) {
      let c = 0;
      while (c < cols) {
        if (!filled[r]![c]) {
          c++;
          continue;
        }
        const start = c;
        while (c < cols && filled[r]![c]) c++;
        runs.push({ start, end: c });
      }
    }
    const keys = new Set(runs.map((run) => `${run.start}:${run.end}`));
    for (const [key, run] of open) {
      if (keys.has(key)) continue;
      silhouette.push({
        x: ((run.start * cell) / fw) * 100,
        y: ((run.row0 * cell) / fh) * 100,
        w: (((run.end - run.start) * cell) / fw) * 100,
        h: ((run.rows * cell) / fh) * 100,
      });
      open.delete(key);
    }
    for (const run of runs) {
      const key = `${run.start}:${run.end}`;
      const existing = open.get(key);
      if (existing) existing.rows++;
      else open.set(key, { ...run, row0: r, rows: 1 });
    }
  }

  // Bar counter: three or more bar seats lying on one axis-aligned line.
  let counter: FloorRect | null = null;
  const bar = tables.filter((t) => t.resourceType === "bar_seat");
  if (bar.length >= 3) {
    const bx = bar.map((t) => t.x);
    const by = bar.map((t) => t.y);
    const spanX = Math.max(...bx) - Math.min(...bx);
    const spanY = Math.max(...by) - Math.min(...by);
    const vertical = spanY >= spanX;
    const along = vertical ? spanY : spanX;
    const across = vertical ? spanX : spanY;
    if (along > 0 && across <= along * 0.25) {
      const half = (edge.bar_seat || 4) * 0.9;
      const pitch = along / (bar.length - 1);
      const x0 = Math.min(...bx) - (vertical ? half : pitch / 2);
      const y0 = Math.min(...by) - (vertical ? pitch / 2 : half);
      const w = vertical
        ? Math.max(...bx) - Math.min(...bx) + 2 * half
        : along + pitch;
      const h = vertical
        ? along + pitch
        : Math.max(...by) - Math.min(...by) + 2 * half;
      const a = place(x0, y0);
      const b = place(x0 + w, y0 + h);
      const left = Math.min(a.x, b.x);
      const top = Math.min(a.y, b.y);
      counter = {
        x: (left / fw) * 100,
        y: (top / fh) * 100,
        w: (Math.abs(b.x - a.x) / fw) * 100,
        h: (Math.abs(b.y - a.y) / fh) * 100,
      };
    }
  }

  // Descriptor refinements (all optional; each replaces only its derived part).
  const pct = (x: number, y: number) => {
    const p = place(x, y);
    return { x: (p.x / fw) * 100, y: (p.y / fh) * 100 };
  };
  const rectPct = (r: { x: number; y: number; w: number; h: number }) => {
    const a = place(r.x, r.y);
    const b = place(r.x + r.w, r.y + r.h);
    return {
      x: (Math.min(a.x, b.x) / fw) * 100,
      y: (Math.min(a.y, b.y) / fh) * 100,
      w: (Math.abs(b.x - a.x) / fw) * 100,
      h: (Math.abs(b.y - a.y) / fh) * 100,
    };
  };
  const outline = descriptor?.outline
    ? descriptor.outline.map((p) => pct(p.x, p.y))
    : null;
  const counters: FloorRect[] = descriptor?.counters
    ? descriptor.counters.map(rectPct)
    : counter
      ? [counter]
      : [];
  const forms = new Map<string, FloorForm>();
  const labels = new Set(tables.map((t) => t.label));
  for (const [label, form] of Object.entries(descriptor?.tableForms ?? {})) {
    if (labels.has(label)) forms.set(label, form);
  }

  return {
    aspect: fw / fh,
    rotated: turn,
    points,
    silhouette: outline ? [] : silhouette,
    counter: counters[0] ?? null,
    counters,
    outline,
    forms,
    tileEdgePct,
  };
}
