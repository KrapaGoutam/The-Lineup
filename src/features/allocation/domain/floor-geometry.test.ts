import { describe, expect, it } from "vitest";

import { deriveFloorGeometry } from "./floor-geometry";
import { DEMO_FLOOR_LAYOUT } from "./floor-layout";

const L = DEMO_FLOOR_LAYOUT;

function overlap(
  a: { x: number; y: number },
  b: { x: number; y: number },
  frameAspect: number,
  minDist: number,
) {
  // Percent of frame width/height -> isotropic distance in "width percent".
  return Math.hypot(a.x - b.x, (a.y - b.y) / frameAspect) < minDist;
}

describe("deriveFloorGeometry", () => {
  it("draws the approved L undistorted: portrait frame, one point per table", () => {
    const g = deriveFloorGeometry(L);
    expect(g.points.size).toBe(27);
    // Tables span x 5.98-56.5 and y 8.07-92.9 plus a margin: clearly taller than wide.
    expect(g.aspect).toBeGreaterThan(0.55);
    expect(g.aspect).toBeLessThan(0.75);
    expect(g.rotated).toBe(false);
    for (const p of g.points.values()) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(100);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(100);
    }
  });

  it("keeps the stored layout's relative geometry (same distances, both axes)", () => {
    const g = deriveFloorGeometry(L);
    const get = (l: string) => g.points.get(l)!;
    // Isotropic: the B1-B2 spacing (4.326 units) in the frame equals the stored spacing.
    const stored = Math.hypot(0, 60.13 - 55.804);
    const measured = Math.hypot(
      get("B1").x - get("B2").x,
      (get("B1").y - get("B2").y) / g.aspect,
    );
    // measured is in "percent of frame width"; convert back using the frame width in units.
    const frameWidthUnits = 50.541 + 12; // x extent + margins
    expect((measured * frameWidthUnits) / 100).toBeCloseTo(stored, 1);
  });

  it("derives a vertical bar counter from the bar seats, in the leg of the L", () => {
    const g = deriveFloorGeometry(L);
    expect(g.counter).not.toBeNull();
    const c = g.counter!;
    expect(c.h).toBeGreaterThan(c.w * 3); // vertical
    const b1 = g.points.get("B1")!;
    const b8 = g.points.get("B8")!;
    expect(b1.x).toBeCloseTo(b8.x, 6); // one vertical line
    expect(b1.x).toBeGreaterThan(c.x);
    expect(b1.x).toBeLessThan(c.x + c.w);
    expect(b8.y).toBeGreaterThan(b1.y);
  });

  it("leaves the void of the L empty: the lower-right of the frame has no silhouette", () => {
    const g = deriveFloorGeometry(L);
    const lowerRight = g.silhouette.filter((r) => r.y > 62 && r.x + r.w > 75);
    expect(lowerRight).toHaveLength(0);
    const upper = g.silhouette.filter((r) => r.y < 20);
    expect(upper.length).toBeGreaterThan(0);
  });

  it("rotates for display only: stored coordinates are never touched", () => {
    const before = JSON.stringify(L);
    const g = deriveFloorGeometry(L, { rotation: 90 });
    expect(JSON.stringify(L)).toBe(before);
    expect(g.rotated).toBe(true);
    expect(g.aspect).toBeGreaterThan(1.3); // turned to landscape
    // 90 degrees clockwise: the bar (left wing, lower part) moves to the top, running left-right.
    const b1 = g.points.get("B1")!;
    const b8 = g.points.get("B8")!;
    expect(b1.y).toBeCloseTo(b8.y, 6);
    expect(b8.x).toBeLessThan(b1.x); // y grew downward -> x shrinks after a clockwise turn
  });

  it("turns automatically only a tall room in a landscape box", () => {
    expect(
      deriveFloorGeometry(L, { rotation: "auto", landscape: false }).rotated,
    ).toBe(false);
    expect(
      deriveFloorGeometry(L, { rotation: "auto", landscape: true }).rotated,
    ).toBe(true);
    const wide = [
      { label: "A", x: 10, y: 10, resourceType: "table" as const },
      { label: "B", x: 90, y: 20, resourceType: "table" as const },
    ];
    expect(
      deriveFloorGeometry(wide, { rotation: "auto", landscape: true }).rotated,
    ).toBe(false);
  });

  it("never reads labels: renaming every table gives identical geometry", () => {
    const renamed = L.map((t, i) => ({ ...t, label: `Q${i}` }));
    const a = deriveFloorGeometry(L);
    const b = deriveFloorGeometry(renamed);
    expect(b.aspect).toBe(a.aspect);
    expect(b.counter).toEqual(a.counter);
    expect(b.silhouette).toEqual(a.silhouette);
    expect([...b.points.values()]).toEqual([...a.points.values()]);
  });

  it("keeps tiles apart: no two tile centres are closer than the smaller tile edge", () => {
    for (const rotation of [0, 90] as const) {
      const g = deriveFloorGeometry(L, { rotation });
      const labels = [...g.points.keys()];
      const edge = Math.min(g.tileEdgePct.table, g.tileEdgePct.bar_seat);
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          expect(
            overlap(
              g.points.get(labels[i]!)!,
              g.points.get(labels[j]!)!,
              g.aspect,
              edge * 0.7,
            ),
            `${labels[i]} vs ${labels[j]} (rot ${rotation})`,
          ).toBe(false);
        }
      }
    }
  });

  it("handles a rectangular legacy layout, a single table and an empty floor", () => {
    const grid = [0, 1, 2].flatMap((r) =>
      [0, 1, 2, 3].map((c) => ({
        label: `T${r * 4 + c}`,
        x: 10 + c * 25,
        y: 15 + r * 30,
        resourceType: "table" as const,
      })),
    );
    const g = deriveFloorGeometry(grid);
    expect(g.points.size).toBe(12);
    expect(g.counter).toBeNull();
    expect(g.aspect).toBeGreaterThan(0.8);
    expect(g.aspect).toBeLessThan(1.6);
    const one = deriveFloorGeometry([
      { label: "T1", x: 5, y: 5, resourceType: "table" },
    ]);
    expect(one.points.get("T1")).toEqual({ x: 50, y: 50 });
    expect(deriveFloorGeometry([]).points.size).toBe(0);
  });

  it("an unrelated table-only floor with no bar seats never gets a counter", () => {
    const g = deriveFloorGeometry(L.filter((t) => t.resourceType === "table"));
    expect(g.counter).toBeNull();
  });
});
