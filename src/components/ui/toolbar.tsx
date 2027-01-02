"use client";

import type { ReactNode } from "react";

import { handleRovingKeyDown } from "@/components/ui/roving-focus";
import { cn } from "@/lib/utils";

/**
 * A grouped row of controls (filters, bulk actions). `role="toolbar"` needs an
 * accessible name. Arrow keys move between direct controls (buttons, links,
 * inputs are skipped on purpose: text fields keep their own arrow keys), and
 * Home/End jump to the ends -- the standard toolbar contract.
 */
export function Toolbar({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className={cn(
        "border-border bg-card rounded-panel flex flex-wrap items-center gap-2 border px-3 py-2",
        className,
      )}
      onKeyDown={(event) => {
        if (
          event.target instanceof HTMLInputElement ||
          event.target instanceof HTMLTextAreaElement ||
          event.target instanceof HTMLSelectElement
        )
          return;
        handleRovingKeyDown(event, {
          itemSelector: "button, a[href]",
          orientation: "horizontal",
        });
      }}
    >
      {children}
    </div>
  );
}

export function ToolbarSeparator({ className }: { className?: string }) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      className={cn("bg-border mx-1 h-6 w-px", className)}
    />
  );
}
