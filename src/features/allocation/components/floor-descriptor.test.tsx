import { readFileSync } from "node:fs";
import path from "node:path";

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FloorDescriptorProvider } from "./floor-descriptor-context";
import { TableMap } from "./table-map";
import {
  DEMO_FLOOR_DESCRIPTOR,
  parseFloorDescriptor,
} from "../domain/floor-descriptor";
import { deriveFloorGeometry } from "../domain/floor-geometry";
import { DEMO_FLOOR_LAYOUT } from "../domain/floor-layout";

const ops = path.resolve(
  process.cwd(),
  "supabase/data-ops/v2-0-16-monks-floor",
);
// The very JSON the data-op applies, so the tested shape IS the shipped shape.
const MONKS = parseFloorDescriptor(
  JSON.parse(readFileSync(path.join(ops, "descriptor.json"), "utf8")),
)!;
const tables = DEMO_FLOOR_LAYOUT.map((t) => ({ ...t, occupiedBy: null }));

describe("floor descriptor parsing", () => {
  it("the demo descriptor is exactly the shipped data-op JSON", () => {
    expect(DEMO_FLOOR_DESCRIPTOR).toEqual(MONKS);
  });

  it("accepts the shipped Monk's descriptor and rejects malformed ones", () => {
    expect(MONKS).not.toBeNull();
    expect(Object.keys(MONKS.tableForms!)).toHaveLength(27);
    for (const bad of [
      null,
      [],
      { version: 2 },
      { version: 1, extra: true },
      { version: 1, outline: [{ x: 0, y: 0 }] },
      { version: 1, counters: [{ x: 0, y: 0, w: -1, h: 1 }] },
      { version: 1, tableForms: { T1: "spaceship" } },
      {
        version: 1,
        outline: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
          { x: "a", y: 2 },
        ],
      },
    ]) {
      expect(parseFloorDescriptor(bad)).toBeNull();
    }
  });
});

describe("floor geometry with a descriptor", () => {
  it("without a descriptor nothing changes: derived silhouette, no outline, no forms", () => {
    const g = deriveFloorGeometry(tables);
    expect(g.outline).toBeNull();
    expect(g.silhouette.length).toBeGreaterThan(0);
    expect(g.forms.size).toBe(0);
    expect(g.counters.length).toBe(1); // the derived vertical bar counter
  });

  it("draws the L from the descriptor, keeps a vertical counter and the table forms", () => {
    const g = deriveFloorGeometry(tables, { descriptor: MONKS });
    expect(g.outline).toHaveLength(6);
    expect(g.silhouette).toHaveLength(0);
    expect(g.counters).toHaveLength(1);
    expect(g.counters[0]!.h).toBeGreaterThan(g.counters[0]!.w);
    expect(g.forms.get("T1")).toBe("booth");
    expect(g.forms.get("T9")).toBe("four_top");
    expect(g.forms.get("B1")).toBe("stool");
    // every table sits inside the drawn frame
    for (const p of g.points.values()) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(100);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(100);
    }
  });

  it("rotation is display-only: inputs are never mutated, forms and counters follow", () => {
    const before = JSON.stringify(tables);
    const a = deriveFloorGeometry(tables, { descriptor: MONKS, rotation: 0 });
    const b = deriveFloorGeometry(tables, { descriptor: MONKS, rotation: 90 });
    expect(JSON.stringify(tables)).toBe(before);
    expect(b.rotated).toBe(true);
    expect(b.aspect).toBeCloseTo(1 / a.aspect, 5);
    // a vertical counter becomes horizontal when the room is turned
    expect(b.counters[0]!.w).toBeGreaterThan(b.counters[0]!.h);
  });

  it("a descriptor label the location does not have is ignored (no crash, no form)", () => {
    const g = deriveFloorGeometry(tables.slice(0, 3), {
      descriptor: { version: 1, tableForms: { ZZ: "booth", T15: "booth" } },
    });
    expect(g.forms.has("ZZ")).toBe(false);
    expect(g.forms.get("T15")).toBe("booth");
  });
});

describe("TableMap with a descriptor", () => {
  it("draws walls, the counter, 13 booth benches and 24 chairs, and keeps every table button", () => {
    render(
      <FloorDescriptorProvider descriptor={MONKS}>
        <TableMap
          tables={tables}
          selectedLabel={null}
          onSelectTable={vi.fn()}
          rotation={0}
        />
      </FloorDescriptorProvider>,
    );
    expect(screen.getByTestId("floor-walls")).toBeInTheDocument();
    expect(screen.getAllByTestId("floor-bar-counter")).toHaveLength(1);
    expect(screen.getAllByTestId("floor-form-booth")).toHaveLength(13);
    expect(screen.getAllByTestId("floor-form-chair")).toHaveLength(24);
    expect(screen.getAllByRole("button")).toHaveLength(27);
    expect(
      screen.getByRole("button", { name: "Table T1, available" }),
    ).toBeInTheDocument();
  });

  it("without a provider the map renders as before (no walls polygon, no furniture)", () => {
    render(
      <TableMap
        tables={tables}
        selectedLabel={null}
        onSelectTable={vi.fn()}
        rotation={0}
      />,
    );
    expect(screen.queryByTestId("floor-walls")).toBeNull();
    expect(screen.queryAllByTestId("floor-form-booth")).toHaveLength(0);
  });
});
