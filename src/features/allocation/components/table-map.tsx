"use client";

import { useMemo, useSyncExternalStore } from "react";
import type * as React from "react";

import { otherTablesInAssignment } from "@/features/allocation/domain/assignment-scope";
import {
  deriveFloorGeometry,
  type FloorRotation,
} from "@/features/allocation/domain/floor-geometry";
import {
  getInitials,
  type ResolvedFloorTable,
} from "@/features/allocation/domain/floor-layout";
import { useFloorDescriptor } from "@/features/allocation/components/floor-descriptor-context";
import { cn } from "@/lib/utils";

/**
 * Shared physical-floor renderer -- Table Rotation Multi-View,
 * IMPLEMENTATION_CONTRACT.md section 11. One implementation for Floor
 * (full interactive map), Picker (embedded next to Grid), and Server
 * Board's "+ Table" (opened in context) -- selection semantics differ per
 * caller, not per copy of this component.
 *
 * Data-driven percentage layout (see floor-layout.ts), not the approved
 * design's reference JPG rendered as the interactive surface -- the JPG
 * only supplied the physical arrangement this file's coordinates encode.
 *
 * Implementation note: the contract suggested "React + SVG/viewBox."
 * This uses a plain relative container with absolutely percentage-
 * positioned native <button> elements instead -- same data-driven,
 * fully responsive outcome, but with correct keyboard/focus/accessible-
 * name semantics for free, which raw SVG shapes would have to hand-roll.
 * Table detail is surfaced by the caller (Floor's side panel via
 * `selectedLabel`; Picker and Servers open this map inside the shared
 * `Dialog`), not a floating panel anchored to a map node.
 */
// #109 U3: a combined assignment is announced on each of its tables. Appended
// after the existing "assigned to <server>" text so the leading part of the
// accessible name is unchanged.
function combinedClause(table: ResolvedFloorTable): string {
  if (!table.occupiedBy) return "";
  const others = otherTablesInAssignment(
    table.occupiedBy.assignmentTables,
    table.label,
  );
  return others.length ? `, combined with ${others.join(" + ")}` : "";
}

// Wide boxes (lg+) are landscape: a tall room is turned to fit there, by display
// only. Server render and the first client render agree on "not landscape".
function subscribeLandscape(onChange: () => void) {
  const query = window.matchMedia("(min-width: 1024px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
export function useLandscapeBox(enabled: boolean): boolean {
  return useSyncExternalStore(
    subscribeLandscape,
    () => enabled && window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
}

export function TableMap({
  tables,
  selectedLabel,
  onSelectTable,
  disabled = false,
  loadError = false,
  fitRatio,
  isTableDisabled,
  className,
  hasOffMapTables = false,
  rotation = "auto",
}: {
  tables: ResolvedFloorTable[];
  selectedLabel: string | null;
  onSelectTable: (label: string) => void;
  disabled?: boolean;
  // Production stability hotfix: true only when the dining_tables query
  // itself failed server-side (allocation-data.ts's
  // physicalTablesQueryFailed) -- distinct from `tables.length === 0`,
  // which is also true for a genuinely empty, correctly-loaded location.
  // Conflating the two used to show "No tables are configured" for a
  // query failure too, which reads as a data/onboarding problem instead
  // of the transient error it actually is.
  loadError?: boolean;
  // V2.0.4 (Combined View): smaller tiles so a dense floor still separates
  // at half-screen width. Same buttons, same accessible names.
  compact?: boolean;
  // V2.0.4: on lg+ the map is sized to the largest box of this width/height
  // ratio that fits its (size-contained) parent, so the whole floor is visible
  // without page scrolling. Below lg it keeps its natural width-driven shape.
  // The parent must set `container-type: size` at lg (see CombinedView).
  fitRatio?: number;
  // V2.0.4: per-table disable (the quick picker disables occupied tables while
  // keeping them visible and identifiable).
  isTableDisabled?: (table: ResolvedFloorTable) => boolean;
  className?: string;
  hasOffMapTables?: boolean;
  /**
   * Display-only turn of the drawn room (stored coordinates are never changed):
   * 0 as stored, 90 clockwise, "auto" turns a tall room when the box is wide.
   */
  rotation?: FloorRotation;
}) {
  const landscape = useLandscapeBox(Boolean(fitRatio));
  const descriptor = useFloorDescriptor();
  const geometry = useMemo(
    () => deriveFloorGeometry(tables, { rotation, landscape, descriptor }),
    [tables, rotation, landscape, descriptor],
  );
  if (loadError) {
    return (
      <div
        className="border-border bg-muted/20 flex aspect-square w-full items-center justify-center rounded-xl border p-6 text-center sm:aspect-video"
        role="status"
      >
        <p className="text-muted-foreground text-sm">
          Couldn&apos;t load the floor layout. Try refreshing the page.
        </p>
      </div>
    );
  }

  // Production parity fix: a genuinely unconfigured location (zero
  // dining_tables rows -- confirmed the root cause of Floor/Picker/
  // Servers all rendering blank in production, see
  // TABLE_ROTATION_FUNCTIONALITY_UPGRADE_1_1.md section 12) must say so
  // explicitly, not render a silent, unexplained empty panel that looks
  // broken. Every caller (Floor, Picker's popup, Server Board's popup)
  // shares this one component, so the message only needs to exist here.
  if (tables.length === 0) {
    return (
      <div
        className="border-border bg-muted/20 flex aspect-square w-full items-center justify-center rounded-xl border p-6 text-center sm:aspect-video"
        role="status"
      >
        <p className="text-muted-foreground text-sm">
          {hasOffMapTables
            ? "No mapped tables for this location."
            : "No tables are configured for this location."}
        </p>
      </div>
    );
  }

  const ratio = geometry.aspect;
  const tileSize = (isBar: boolean) =>
    isBar
      ? `clamp(0.5rem, ${geometry.tileEdgePct.bar_seat}cqw, 2.25rem)`
      : `clamp(0.5rem, ${geometry.tileEdgePct.table}cqw, 2.75rem)`;
  // Tiles never grow past the gap to their neighbour (so they cannot overlap); the label
  // scales with the tile. Cramped maps stay selectable through the Picker, Grid and Combined.
  const tileFont = (isBar: boolean) =>
    `clamp(6px, ${(isBar ? geometry.tileEdgePct.bar_seat : geometry.tileEdgePct.table) * 0.4}cqw, 11px)`;

  return (
    <div
      className={cn(
        "border-border bg-muted/20 [container-type:size] relative mx-auto aspect-[var(--map-ratio)] overflow-hidden rounded-xl border",
        fitRatio
          ? "w-[min(100%,calc(var(--map-ratio)*60vh))] lg:w-[min(100cqw,calc(100cqh*var(--map-ratio)))]"
          : "w-[min(100%,calc(var(--map-ratio)*75vh))]",
        className,
      )}
      style={{ "--map-ratio": ratio } as React.CSSProperties}
      role="group"
      aria-label="Floor map"
      data-rotated={geometry.rotated ? "true" : "false"}
    >
      <svg
        data-testid="floor-room"
        className="pointer-events-none absolute inset-0 size-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {/* A descriptor wall outline replaces the derived silhouette. */}
        {geometry.outline ? (
          <polygon
            data-testid="floor-walls"
            points={geometry.outline.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="var(--card)"
            stroke="var(--border)"
            strokeWidth="2.4"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {/* Bordered underlay + filled run rectangles read as one room outline. */}
        <g
          stroke="var(--border)"
          strokeWidth="2.4"
          vectorEffect="non-scaling-stroke"
          fill="var(--border)"
        >
          {geometry.silhouette.map((r, i) => (
            <rect
              key={i}
              x={r.x}
              y={r.y}
              width={r.w}
              height={r.h}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
        <g fill="var(--card)">
          {geometry.silhouette.map((r, i) => (
            <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} />
          ))}
        </g>
        {geometry.counters.map((counter, i) => (
          <rect
            key={i}
            data-testid="floor-bar-counter"
            x={counter.x}
            y={counter.y}
            width={counter.w}
            height={counter.h}
            rx="0.8"
            fill="var(--muted)"
            stroke="var(--border)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {tables.map((table) => {
        const form = geometry.forms.get(table.label);
        if (!form || form === "table" || form === "stool") return null;
        const at = geometry.points.get(table.label)!;
        return (
          <TableForm
            key={`form-${table.label}`}
            form={form}
            x={at.x}
            y={at.y}
            size={tileSize(table.resourceType === "bar_seat")}
            turned={geometry.rotated}
          />
        );
      })}
      {tables.map((table) => {
        const at = geometry.points.get(table.label)!;
        const occupied = Boolean(table.occupiedBy);
        const selected = selectedLabel === table.label;
        const isBar = table.resourceType === "bar_seat";
        return (
          <button
            key={table.label}
            type="button"
            disabled={disabled || isTableDisabled?.(table) === true}
            onClick={() => onSelectTable(table.label)}
            aria-label={
              occupied
                ? `Table ${table.label}, assigned to ${table.occupiedBy!.name}${combinedClause(table)}`
                : `Table ${table.label}, available`
            }
            aria-pressed={selected}
            className={cn(
              "border-border bg-card focus-visible:ring-ring absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center border font-mono font-bold shadow-sm transition-transform focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
              "leading-tight",
              isBar ? "rounded-full" : "rounded-lg",
              // Selected is a separate, temporary state from ownership --
              // a stronger ring plus an offset so it stays visible on top
              // of any server accent color, never confusable with
              // ownership itself.
              selected &&
                "ring-primary ring-offset-background ring-2 ring-offset-2",
              // Matches Badge's tone="success" convention (--ok token) --
              // never a raw Tailwind color, so this reads correctly in
              // both themes instead of only the one it happened to look
              // right in.
              !occupied && "border-ok/40 bg-ok/10 text-ok hover:bg-ok/20",
            )}
            style={{
              left: `${at.x}%`,
              top: `${at.y}%`,
              width: tileSize(isBar),
              height: tileSize(isBar),
              fontSize: tileFont(isBar),
              ...(occupied
                ? {
                    backgroundColor: `color-mix(in srgb, ${table.occupiedBy!.color} 25%, var(--card))`,
                    borderColor: table.occupiedBy!.color,
                    color: table.occupiedBy!.color,
                  }
                : undefined),
            }}
          >
            {occupied ? (
              <>
                <span className="text-[0.85em]">{table.label}</span>
                <span className="text-[0.72em] tracking-wide">
                  {getInitials(table.occupiedBy!.name)}
                </span>
              </>
            ) : (
              table.label
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Decorative furniture behind a table tile, from the descriptor only: a booth
 * bench, or chairs around a two-top / four-top. Never interactive and hidden
 * from assistive tech (the table button carries the meaning).
 */
function TableForm({
  form,
  x,
  y,
  size,
  turned,
}: {
  form: "booth" | "two_top" | "four_top";
  x: number;
  y: number;
  size: string;
  turned: boolean;
}) {
  const base: React.CSSProperties = {
    left: `${x}%`,
    top: `${y}%`,
    position: "absolute",
    pointerEvents: "none",
    transform: "translate(-50%, -50%)",
  };
  if (form === "booth") {
    return (
      <span
        aria-hidden="true"
        data-testid="floor-form-booth"
        className="bg-primary/25 border-primary/40 rounded-md border"
        style={{
          ...base,
          width: `calc(${size} * 1.55)`,
          height: `calc(${size} * 1.3)`,
        }}
      />
    );
  }
  // Chairs sit just outside the tile: 2 on opposite sides, or 4.
  const chair = `calc(${size} * 0.32)`;
  const out = `calc(${size} * 0.5 + ${size} * 0.2)`;
  const spots =
    form === "four_top"
      ? [
          ["0", `-${out}`],
          ["0", out],
          [`-${out}`, "0"],
          [out, "0"],
        ]
      : turned
        ? [
            ["0", `-${out}`],
            ["0", out],
          ]
        : [
            [`-${out}`, "0"],
            [out, "0"],
          ];
  return (
    <>
      {spots.map(([dx, dy], i) => (
        <span
          key={i}
          aria-hidden="true"
          data-testid="floor-form-chair"
          className="bg-muted border-border rounded-full border"
          style={{
            ...base,
            width: chair,
            height: chair,
            transform: `translate(-50%, -50%) translate(${dx}, ${dy})`,
          }}
        />
      ))}
    </>
  );
}
