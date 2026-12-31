"use client";

import type { ReactNode } from "react";

import { handleRovingKeyDown } from "@/components/ui/roving-focus";
import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
};

/**
 * One choice from a small set (Combined / Grid / Floor, day / week, ...).
 * Semantics: a `radiogroup` -- exactly one radio is in the tab order (the
 * selected one) and arrow keys move AND select, matching native radios.
 * Each segment keeps a 44px touch target (design-system rule).
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  onValueChange,
  options,
  className,
  size = "default",
}: {
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  className?: string;
  size?: "default" | "sm";
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "border-input bg-inset rounded-control inline-flex items-center gap-0.5 border p-0.5",
        className,
      )}
      onKeyDown={(event) => {
        const handled = handleRovingKeyDown(event, {
          itemSelector: '[role="radio"]',
          orientation: "horizontal",
        });
        if (handled) {
          const active = document.activeElement;
          if (active instanceof HTMLElement && active.dataset.value)
            onValueChange(active.dataset.value as T);
        }
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            data-value={option.value}
            data-disabled={option.disabled ? "true" : undefined}
            disabled={option.disabled}
            tabIndex={selected ? 0 : -1}
            onClick={() => onValueChange(option.value)}
            className={cn(
              "focus-visible:ring-ring focus-visible:ring-offset-background inline-flex items-center justify-center gap-1.5 rounded-[calc(var(--r-control)-2px)] px-3.5 text-sm font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
              size === "sm" ? "min-h-9 text-xs" : "min-h-11",
              selected
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-muted",
            )}
          >
            {option.icon ? (
              <span aria-hidden="true" className="inline-flex [&_svg]:size-4">
                {option.icon}
              </span>
            ) : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The module view switcher (e.g. Allocation Combined / Grid / Floor). It is
 * the segmented control with the label the design calls "View"; modules pass
 * their own options so the primitive stays business-logic free.
 */
export function ViewSwitcher<T extends string>(
  props: Omit<Parameters<typeof SegmentedControl<T>>[0], "label"> & {
    label?: string;
  },
) {
  const { label = "View", ...rest } = props;
  return <SegmentedControl<T> label={label} {...rest} />;
}
