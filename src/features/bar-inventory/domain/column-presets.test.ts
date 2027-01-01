import { describe, expect, it } from "vitest";

import {
  defaultInventoryLayout,
  INVENTORY_COLUMN_PRESETS,
  INVENTORY_DEFAULT_SHOWN,
  layoutFromPreset,
  moveColumn,
  pinFirst,
  sameLayout,
} from "./column-presets";
import { INVENTORY_COLUMNS } from "./inventory-rows";

const ALL = [
  "vendor",
  "name",
  "selection",
  "category",
  "subcategory",
  "size",
  "unit",
  "sku",
  "onHand",
  "backup",
  "total",
  "cutoff",
  "warning",
  "par",
  "status",
  "dateAlert",
];

describe("inventory column presets", () => {
  it("the default layout hides the wide columns and pins selection + name first", () => {
    const layout = defaultInventoryLayout(ALL);
    expect(layout.order.slice(0, 2)).toEqual(["selection", "name"]);
    expect(layout.hidden).toEqual(
      expect.arrayContaining(["vendor", "subcategory", "size", "sku", "par"]),
    );
    expect(layout.hidden).not.toContain("name");
    expect(layout.hidden).not.toContain("selection");
    for (const id of INVENTORY_DEFAULT_SHOWN.filter((c) => ALL.includes(c)))
      expect(layout.hidden).not.toContain(id);
  });

  it("every id a preset shows is a real Inventory column", () => {
    const real = new Set(INVENTORY_COLUMNS.map((c) => c.id));
    for (const preset of INVENTORY_COLUMN_PRESETS)
      for (const id of preset.show) expect(real.has(id)).toBe(true);
  });

  it("presets never hide a pinned column, even if they omit it", () => {
    for (const preset of INVENTORY_COLUMN_PRESETS) {
      const layout = layoutFromPreset(preset, ALL);
      expect(layout.hidden).not.toContain("name");
      expect(layout.hidden).not.toContain("selection");
      expect(layout.order.slice(0, 2)).toEqual(["selection", "name"]);
      expect(new Set(layout.order).size).toBe(ALL.length);
    }
  });

  it("the Detailed preset shows every column", () => {
    const detailed = INVENTORY_COLUMN_PRESETS.find((p) => p.id === "detailed")!;
    expect(layoutFromPreset(detailed, ALL).hidden).toEqual([]);
  });

  it("ignores ids the table does not have", () => {
    const layout = layoutFromPreset(
      { id: "x", label: "x", show: ["total", "ghost"] },
      ["name", "total", "unit"],
    );
    expect(layout).toEqual({
      hidden: ["unit"],
      order: ["name", "total", "unit"],
    });
  });

  it("moveColumn swaps neighbours but never crosses a pinned column", () => {
    const order = ["selection", "name", "category", "unit"];
    expect(moveColumn(order, "unit", -1)).toEqual([
      "selection",
      "name",
      "unit",
      "category",
    ]);
    expect(moveColumn(order, "category", -1)).toEqual(order);
    expect(moveColumn(order, "name", 1)).toEqual(order);
    expect(moveColumn(order, "unit", 1)).toEqual(order);
  });

  it("pinFirst restores pinned columns to the front of a stale stored order", () => {
    expect(pinFirst(["vendor", "name", "selection", "unit"])).toEqual([
      "selection",
      "name",
      "vendor",
      "unit",
    ]);
  });

  it("sameLayout ignores hidden ordering", () => {
    expect(
      sameLayout(
        { hidden: ["a", "b"], order: ["x", "a", "b"] },
        { hidden: ["b", "a"], order: ["x", "a", "b"] },
      ),
    ).toBe(true);
    expect(
      sameLayout(
        { hidden: ["a"], order: ["x", "a", "b"] },
        { hidden: ["a"], order: ["a", "x", "b"] },
      ),
    ).toBe(false);
  });
});
