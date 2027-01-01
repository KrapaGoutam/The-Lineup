import { describe, expect, it } from "vitest";

import { bottleGlyphFor, hueFromText } from "./bottle-glyph";

describe("bottleGlyphFor", () => {
  it("draws by unit type and colours by category", () => {
    expect(bottleGlyphFor({ name: "A", unitType: "can" }, "Beer").kind).toBe(
      "can",
    );
    expect(bottleGlyphFor({ name: "A", unitType: "case" }, "Beer").kind).toBe(
      "box",
    );
    expect(bottleGlyphFor({ name: "A", unitType: "keg" }, null).kind).toBe(
      "box",
    );
    expect(bottleGlyphFor({ name: "A", unitType: "bottle" }, null).kind).toBe(
      "bottle",
    );
    const a = bottleGlyphFor({ name: "A", unitType: "bottle" }, "Spirits");
    const b = bottleGlyphFor({ name: "B", unitType: "bottle" }, "Spirits");
    expect(a.hue).toBe(b.hue);
  });

  it("hue is stable and in range", () => {
    expect(hueFromText("Spirits")).toBe(hueFromText("Spirits"));
    for (const text of ["", "x", "Liqueur", "a very long category name"]) {
      const hue = hueFromText(text);
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThan(360);
    }
  });
});
