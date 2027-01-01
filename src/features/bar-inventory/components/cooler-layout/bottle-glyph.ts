import type { ProductView } from "../../domain/inventory-types";

export type BottleKind = "bottle" | "can" | "box";

/** Stable 0-359 hue from text, so a category always draws in the same colour. */
export function hueFromText(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 360;
  }
  return hash;
}

/**
 * How a product is drawn in the cooler illustrations. Purely presentational:
 * the shape follows the product's unit type, the colour follows its category
 * (falling back to its name). It never reads or changes stock.
 */
export function bottleGlyphFor(
  product: Pick<ProductView, "name" | "unitType">,
  categoryName: string | null,
): { kind: BottleKind; hue: number } {
  const kind: BottleKind =
    product.unitType === "can"
      ? "can"
      : product.unitType === "case" ||
          product.unitType === "pack" ||
          product.unitType === "keg"
        ? "box"
        : "bottle";
  return { kind, hue: hueFromText(categoryName ?? product.name) };
}
