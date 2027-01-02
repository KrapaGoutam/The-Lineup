"use client";

import { ArrowDown, ArrowUp, Columns3 } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

import {
  layoutFromPreset,
  moveColumn,
  PINNED_COLUMN_IDS,
  sameLayout,
  type ColumnPreset,
} from "../../domain/column-presets";
import type { ColumnLayout } from "../../domain/saved-views";
import { useOutsideDismiss } from "./use-outside-dismiss";
import { usePanelFocus } from "./use-panel-focus";

export type PanelColumn = { id: string; label: string };

/**
 * The approved Columns panel (Review 3 D-columns): one compact control that is
 * a popover on desktop, a right drawer on tablets and a bottom sheet on phones
 * (CSS only, one markup). It edits the SAME `{ hidden, order }` layout the
 * table already persists (localStorage and saved views); it adds no storage.
 *
 * Changes preview live, so the table behind the panel shows the result.
 * `Apply` keeps them and closes; `Cancel` restores the layout from when the
 * panel opened. Escape, a press outside, and the Close button keep the
 * current layout (this matches how the chooser behaved before the redesign).
 */
export function ColumnsPanel({
  columns,
  layout,
  onLayout,
  presets,
  defaultLayout,
  onSaveView,
  pinned = PINNED_COLUMN_IDS,
  locked = pinned,
}: {
  columns: readonly PanelColumn[];
  layout: ColumnLayout;
  onLayout: (layout: ColumnLayout) => void;
  presets: readonly ColumnPreset[];
  defaultLayout: ColumnLayout;
  /** Opens the existing Save View dialog (hidden + order preselected). */
  onSaveView?: () => void;
  pinned?: readonly string[];
  /** Columns that cannot be hidden (a superset of the pinned ones). */
  locked?: readonly string[];
}) {
  const [open, setOpen] = useState(false);
  const [baseline, setBaseline] = useState<ColumnLayout | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const allIds = columns.map((c) => c.id);
  const label = (id: string) => columns.find((c) => c.id === id)?.label ?? id;
  const listed = layout.order.filter(
    (id) => allIds.includes(id) && id !== "selection",
  );
  const movable = listed.filter((id) => !pinned.includes(id));
  const pinnedListed = listed.filter((id) => pinned.includes(id));
  const shownIds = listed.filter((id) => !layout.hidden.includes(id));
  const presetMatch = presets.find((p) =>
    sameLayout(layoutFromPreset(p, allIds, pinned), layout),
  );

  const close = useCallback(() => setOpen(false), []);
  useOutsideDismiss(open, [triggerRef, panelRef], close);
  usePanelFocus(open, panelRef, triggerRef);

  const toggle = (id: string) =>
    onLayout({
      order: layout.order,
      hidden: layout.hidden.includes(id)
        ? layout.hidden.filter((h) => h !== id)
        : [...layout.hidden, id],
    });

  return (
    <span className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        className={cn(buttonVariants({ variant: "outline" }))}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (!open) setBaseline(layout);
          setOpen((v) => !v);
        }}
      >
        <Columns3 aria-hidden="true" /> Columns
      </button>
      {open ? (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          />
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label="Choose columns"
            data-testid="columns-panel"
            className={cn(
              "bg-popover text-popover-foreground border-border z-50 flex flex-col overflow-hidden border shadow-2xl",
              // Phone: bottom sheet.
              "rounded-t-dialog fixed inset-x-0 bottom-0 max-h-[88dvh]",
              // Tablet: right drawer.
              "md:rounded-l-dialog md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[26rem] md:rounded-tr-none",
              // Desktop: popover under the button, opening rightwards from its left edge (the button sits
              // at the left of the toolbar, so a right-anchored 32rem panel ran off the screen).
              "lg:rounded-panel lg:absolute lg:inset-auto lg:top-full lg:left-0 lg:mt-2 lg:max-h-[min(38rem,75vh)] lg:w-[32rem] lg:max-w-[calc(100vw-2rem)]",
            )}
          >
            <div className="border-border flex items-start justify-between gap-3 border-b px-4 py-3">
              <div>
                <h3 className="text-base font-semibold">Columns</h3>
                <p className="text-muted-foreground text-xs" role="status">
                  {shownIds.length} of {listed.length} shown
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={close}>
                Close
              </Button>
            </div>

            <div className="flex flex-col gap-2 overflow-y-auto px-4 py-3">
              {presets.length > 0 ? (
                <label className="flex items-center gap-3 text-sm">
                  <span className="shrink-0">Start from</span>
                  <Select
                    aria-label="Start from preset"
                    value={presetMatch?.id ?? ""}
                    onChange={(event) => {
                      const preset = presets.find(
                        (p) => p.id === event.target.value,
                      );
                      if (preset)
                        onLayout(layoutFromPreset(preset, allIds, pinned));
                    }}
                  >
                    <option value="" disabled>
                      Custom
                    </option>
                    {presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                </label>
              ) : null}
              <p className="text-muted-foreground text-xs">
                Visible now: {shownIds.map(label).join(", ")}.
              </p>

              <ul className="divide-border border-border divide-y border-t">
                {pinnedListed.map((id) => (
                  <li key={id} className="flex min-h-11 items-center gap-2">
                    <label className="flex flex-1 items-center gap-3 py-1 text-sm font-semibold">
                      <input
                        type="checkbox"
                        className="size-5"
                        checked
                        disabled
                        aria-label={label(id)}
                      />
                      {label(id)}
                    </label>
                    <span className="border-border bg-muted text-muted-foreground rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap">
                      Required · first
                    </span>
                  </li>
                ))}
                {movable.map((id, index) => (
                  <li key={id} className="flex min-h-12 items-center gap-1">
                    <label className="hover:bg-muted flex flex-1 items-center gap-3 rounded-lg py-1 text-sm">
                      <input
                        type="checkbox"
                        className="size-5"
                        checked={!layout.hidden.includes(id)}
                        disabled={locked.includes(id)}
                        onChange={() => toggle(id)}
                      />
                      {label(id)}
                    </label>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={`Move ${label(id)} up`}
                      disabled={index === 0}
                      onClick={() =>
                        onLayout({
                          hidden: layout.hidden,
                          order: moveColumn(layout.order, id, -1, pinned),
                        })
                      }
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={`Move ${label(id)} down`}
                      disabled={index === movable.length - 1}
                      onClick={() =>
                        onLayout({
                          hidden: layout.hidden,
                          order: moveColumn(layout.order, id, 1, pinned),
                        })
                      }
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-border flex flex-col gap-2 border-t px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  onClick={() =>
                    onLayout({
                      hidden: [],
                      order: layout.order,
                    })
                  }
                >
                  Show all
                </Button>
                <Button
                  variant="outline"
                  onClick={() => onLayout(defaultLayout)}
                >
                  Reset to Default
                </Button>
                <span className="flex-1" />
                <Button
                  variant="outline"
                  onClick={() => {
                    if (baseline) onLayout(baseline);
                    close();
                  }}
                >
                  Cancel
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {onSaveView ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      close();
                      onSaveView();
                    }}
                  >
                    Save as My Saved View
                  </Button>
                ) : null}
                <Button onClick={close}>Apply</Button>
              </div>
              <p className="text-muted-foreground text-[11px] leading-snug">
                A screen preference only. Stock, products, permissions and
                exports do not change. Phones show cards; this layout applies to
                the table on larger screens.
              </p>
            </div>
          </div>
        </>
      ) : null}
    </span>
  );
}
