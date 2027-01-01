"use client";

import { Pencil } from "lucide-react";
import { useMemo } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import {
  STORAGE_AREA_KIND_LABELS,
  type ProductView,
  type StorageAreaView,
  type StoragePlacementView,
  type StorageShelfView,
} from "../../domain/inventory-types";
import { bottleGlyphFor, type BottleKind } from "./bottle-glyph";

/** One product as the front view draws it (real data only). */
export type FrontItem = {
  id: string;
  name: string;
  kind: BottleKind;
  hue: number;
};

export type FrontShelf = { id: string; name: string; items: FrontItem[] };

/**
 * Builds the front view's shelves from the area's REAL shelves and placements.
 * Nothing is invented: no temperature, no slots the data does not have.
 */
export function buildFrontShelves(
  shelves: readonly StorageShelfView[],
  placementsByShelf: ReadonlyMap<string, StoragePlacementView[]>,
  productMap: ReadonlyMap<string, ProductView>,
  categoryName: (product: ProductView) => string | null,
): FrontShelf[] {
  return shelves.map((shelf) => ({
    id: shelf.id,
    name: shelf.name,
    items: (placementsByShelf.get(shelf.id) ?? [])
      .map((placement) => productMap.get(placement.productId))
      .filter((product): product is ProductView => !!product)
      .map((product) => ({
        id: product.id,
        name: product.name,
        ...bottleGlyphFor(product, categoryName(product)),
      })),
  }));
}

/** Area kinds drawn behind glass doors; everything else is open shelving. */
export function hasGlassDoors(kind: StorageAreaView["kind"]): boolean {
  return kind === "cooler" || kind === "freezer";
}

/** The product glyph (bottle, can or box) shared by the front and inside views. */
export function BottleIcon({
  item,
}: {
  item: Pick<FrontItem, "kind" | "hue">;
}) {
  const body = `hsl(${item.hue} 34% 64%)`;
  const shade = `hsl(${item.hue} 30% 46%)`;
  if (item.kind === "box") {
    return (
      <svg
        viewBox="0 0 44 30"
        className="h-8 w-11 shrink-0 drop-shadow"
        aria-hidden="true"
      >
        <rect x="1" y="2" width="42" height="27" rx="3" fill={body} />
        <rect x="1" y="2" width="42" height="6" rx="3" fill={shade} />
        <rect x="11" y="13" width="22" height="7" rx="1.5" fill="#fffaf0" />
      </svg>
    );
  }
  if (item.kind === "can") {
    return (
      <svg
        viewBox="0 0 22 40"
        className="h-10 w-5 shrink-0 drop-shadow"
        aria-hidden="true"
      >
        <rect x="2" y="3" width="18" height="35" rx="4" fill={body} />
        <rect x="2" y="3" width="18" height="5" rx="2.5" fill={shade} />
        <rect x="6" y="16" width="10" height="9" rx="1.5" fill="#fffaf0" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 72"
      className="h-[4.5rem] w-6 shrink-0 drop-shadow"
      aria-hidden="true"
    >
      <rect x="9" y="1" width="6" height="15" rx="2" fill={body} />
      <path
        d="M9 14h6c0 6 7 8 7 20v33a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V34c0-12 7-14 7-20z"
        fill={body}
      />
      <rect x="2" y="38" width="20" height="17" fill={shade} opacity=".25" />
      <rect x="6" y="40" width="12" height="13" rx="1.5" fill="#fffaf0" />
    </svg>
  );
}

function ShelfRow({
  items,
  tone,
}: {
  items: FrontItem[];
  tone: "glass" | "open";
}) {
  return (
    <div className="relative flex min-h-[7.5rem] items-end gap-2 px-4 pt-3">
      <div className="relative z-10 flex flex-wrap items-end gap-2 pb-1.5">
        {items.map((item) => (
          <span key={item.id} title={item.name} className="inline-flex">
            <BottleIcon item={item} />
          </span>
        ))}
      </div>
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-x-3 bottom-0 h-1.5 rounded-full",
          tone === "glass"
            ? "bg-gradient-to-r from-slate-400/60 via-slate-200/70 to-slate-400/60"
            : "bg-gradient-to-r from-amber-900/40 via-amber-700/30 to-amber-900/40",
        )}
      />
    </div>
  );
}

/**
 * The outside (front) view of one storage area: a premium illustration drawn
 * only from the area's name, type, shelves and placements. Coolers and
 * freezers show glass doors; every other type shows open shelving, so any
 * storage area renders generically. Decorative (the text list beside it and
 * the inside view carry the same facts), hence `role="img"` with a summary.
 */
export function AreaFront({
  area,
  shelves,
  placedCount,
  onOpen,
  onEdit,
  maxShelves = 5,
}: {
  area: StorageAreaView;
  shelves: FrontShelf[];
  placedCount: number;
  onOpen: () => void;
  onEdit: () => void;
  maxShelves?: number;
}) {
  const doors = hasGlassDoors(area.kind);
  const shown = useMemo(
    () => shelves.slice(0, maxShelves),
    [shelves, maxShelves],
  );
  const hidden = shelves.length - shown.length;
  const summary = `${area.name}, ${STORAGE_AREA_KIND_LABELS[area.kind]}: ${shelves.length} ${shelves.length === 1 ? "shelf" : "shelves"}, ${placedCount} placed`;

  return (
    <section
      data-testid="area-front"
      aria-label={`${area.name} front view`}
      className="rounded-[1.75rem] border border-slate-400/60 bg-gradient-to-b from-slate-200 via-slate-100 to-slate-300 p-4 shadow-lg dark:border-slate-600 dark:from-slate-700 dark:via-slate-800 dark:to-slate-900"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {area.name}
          </h3>
          <span className="rounded-full border border-slate-400/60 bg-white/60 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-black/30 dark:text-slate-200">
            {STORAGE_AREA_KIND_LABELS[area.kind]}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {shelves.length} {shelves.length === 1 ? "shelf" : "shelves"} ·{" "}
            {placedCount} placed
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={onEdit}
            aria-label={`Edit ${area.name}`}
            className="min-h-9 gap-1 bg-white/70 text-xs dark:bg-black/20"
          >
            <Pencil className="size-3.5" aria-hidden="true" /> Edit
          </Button>
        </div>
      </div>

      <div role="img" aria-label={summary}>
        {shown.length === 0 ? (
          <div className="flex min-h-64 items-center justify-center rounded-2xl border border-dashed border-slate-400/70 bg-white/40 p-6 text-center text-sm text-slate-700 dark:bg-black/20 dark:text-slate-300">
            No shelves yet. Open the rack to add the first shelf.
          </div>
        ) : doors ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {[0, 1].map((side) => (
              <div
                key={side}
                className="relative overflow-hidden rounded-2xl border-4 border-slate-500/70 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 shadow-inner"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/15 via-transparent to-transparent"
                />
                {shown.map((shelf) => {
                  const half = Math.ceil(shelf.items.length / 2);
                  const items =
                    side === 0
                      ? shelf.items.slice(0, half)
                      : shelf.items.slice(half);
                  return <ShelfRow key={shelf.id} items={items} tone="glass" />;
                })}
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-1/3 h-1/3 w-1.5 rounded-full bg-slate-300/80",
                    side === 0 ? "right-2" : "left-2",
                  )}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-2xl border-4 border-amber-900/30 bg-gradient-to-b from-stone-100 to-amber-100/70 shadow-inner dark:border-amber-200/20 dark:from-stone-800 dark:to-stone-900">
            {shown.map((shelf) => (
              <ShelfRow key={shelf.id} items={shelf.items} tone="open" />
            ))}
          </div>
        )}
        {hidden > 0 ? (
          <p className="mt-2 text-center text-xs text-slate-700 dark:text-slate-300">
            +{hidden} more {hidden === 1 ? "shelf" : "shelves"} inside
          </p>
        ) : null}
      </div>

      {doors ? (
        <div
          aria-hidden="true"
          className="mt-3 h-4 rounded-sm bg-[repeating-linear-gradient(90deg,#64748b_0_3px,#94a3b8_3px_7px)] opacity-70"
        />
      ) : null}
      <Button
        onClick={onOpen}
        aria-label={`View Rack: ${area.name}`}
        className="mt-3 w-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
      >
        View Rack
      </Button>
    </section>
  );
}
