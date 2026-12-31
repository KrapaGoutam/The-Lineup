"use client";

import { ArrowLeft, LayoutDashboard, MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Menu } from "@/components/ui/menu";
import { SegmentedControl } from "@/components/ui/segmented-control";

export type AllocationView =
  | "combined"
  | "grid"
  | "floor"
  | "picker"
  | "servers"
  | "dashboard";

const PRIMARY = ["combined", "grid", "floor"] as const;
type PrimaryView = (typeof PRIMARY)[number];

const SECONDARY_NAME: Record<Exclude<AllocationView, PrimaryView>, string> = {
  picker: "Picker",
  servers: "Servers",
  dashboard: "Allocation dashboard",
};

function isPrimary(view: AllocationView): view is PrimaryView {
  return (PRIMARY as readonly string[]).includes(view);
}

/**
 * The visible Allocation view switch. Primary working views are Combined (the
 * default), Grid and Floor. The Allocation Dashboard is a quiet secondary
 * control, and the Table picker and Servers views stay one menu away. It only
 * changes which view is shown (display state); it never writes. The six view
 * states and their (screen-reader) tabs are unchanged.
 */
export function AllocationViewBar({
  view,
  onSelect,
}: {
  view: AllocationView;
  onSelect: (view: AllocationView) => void;
}) {
  if (!isPrimary(view)) {
    return (
      <div
        className="flex flex-wrap items-center gap-2"
        data-testid="allocation-view-bar"
      >
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onSelect("combined")}
        >
          <ArrowLeft aria-hidden="true" /> Back to Combined
        </Button>
        <span className="text-muted-foreground text-sm font-medium">
          {SECONDARY_NAME[view]}
        </span>
      </div>
    );
  }
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="allocation-view-bar"
    >
      <SegmentedControl<PrimaryView>
        label="Allocation view"
        size="sm"
        value={view}
        onValueChange={onSelect}
        options={[
          { value: "combined", label: "Combined" },
          { value: "grid", label: "Grid" },
          { value: "floor", label: "Floor" },
        ]}
      />
      <Button
        size="sm"
        variant="ghost"
        aria-label="Open Allocation dashboard"
        onClick={() => onSelect("dashboard")}
      >
        <LayoutDashboard aria-hidden="true" /> Dashboard
      </Button>
      <Menu
        label="Other views"
        align="end"
        triggerContent={
          <>
            <MoreHorizontal aria-hidden="true" />
            <span className="whitespace-nowrap">Other views</span>
          </>
        }
        items={[
          {
            id: "picker",
            label: "Picker",
            onSelect: () => onSelect("picker"),
          },
          {
            id: "servers",
            label: "Servers",
            onSelect: () => onSelect("servers"),
          },
        ]}
      />
    </div>
  );
}
