"use client";

import type { ReactNode } from "react";

import { handleRovingKeyDown } from "@/components/ui/roving-focus";
import { cn } from "@/lib/utils";

export type TabItem<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
};

export function tabId(idBase: string, value: string) {
  return `${idBase}-tab-${value}`;
}
export function tabPanelId(idBase: string, value: string) {
  return `${idBase}-panel-${value}`;
}

/**
 * Underlined tab list (WAI-ARIA tabs, automatic activation). Pair with
 * `TabPanel` using the same `idBase` so `aria-controls` / `aria-labelledby`
 * line up. Modules that navigate by URL instead of by panel can render the
 * list alone; `aria-current` navigation tabs in the shell are a separate
 * pattern and do not use this component.
 */
export function Tabs<T extends string>({
  idBase,
  label,
  value,
  onValueChange,
  items,
  className,
}: {
  idBase: string;
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  items: readonly TabItem<T>[];
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        "border-border flex gap-1 overflow-x-auto border-b",
        className,
      )}
      onKeyDown={(event) => {
        const handled = handleRovingKeyDown(event, {
          itemSelector: '[role="tab"]',
          orientation: "horizontal",
        });
        if (handled) {
          const active = document.activeElement;
          if (active instanceof HTMLElement && active.dataset.value)
            onValueChange(active.dataset.value as T);
        }
      }}
    >
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            id={tabId(idBase, item.value)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={tabPanelId(idBase, item.value)}
            data-value={item.value}
            data-disabled={item.disabled ? "true" : undefined}
            disabled={item.disabled}
            tabIndex={selected ? 0 : -1}
            onClick={() => onValueChange(item.value)}
            className={cn(
              "focus-visible:ring-ring -mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-3.5 text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50",
              selected
                ? "border-primary text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {item.icon ? (
              <span aria-hidden="true" className="inline-flex [&_svg]:size-4">
                {item.icon}
              </span>
            ) : null}
            {item.label}
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  idBase,
  value,
  active,
  children,
  className,
}: {
  idBase: string;
  value: string;
  active: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="tabpanel"
      id={tabPanelId(idBase, value)}
      aria-labelledby={tabId(idBase, value)}
      hidden={!active}
      tabIndex={0}
      className={cn(
        "focus-visible:ring-ring outline-none focus-visible:ring-2",
        className,
      )}
    >
      {active ? children : null}
    </div>
  );
}
