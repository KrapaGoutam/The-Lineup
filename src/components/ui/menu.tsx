"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { useDismiss } from "@/components/ui/popover";
import { handleRovingKeyDown } from "@/components/ui/roving-focus";
import { cn } from "@/lib/utils";

export type MenuItem = {
  id: string;
  label: string;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Why the action is unavailable; shown as the item's description. */
  disabledReason?: string;
};

/**
 * Action menu (row actions, "More options"). WAI-ARIA menu button pattern:
 * ArrowDown/Enter/Space on the trigger opens and focuses the first item,
 * arrows move, Home/End jump, Escape closes and returns focus to the
 * trigger, Tab closes, choosing an item closes. Disabled items stay visible
 * with their reason (never rely on colour alone to say why).
 */
export function Menu({
  label,
  triggerContent,
  items,
  align = "end",
  variant = "ghost",
  size = "icon",
  className,
}: {
  label: string;
  triggerContent: ReactNode;
  items: readonly MenuItem[];
  align?: "start" | "end";
  variant?: "default" | "secondary" | "ghost" | "outline";
  /** `icon` (default) is a square icon button; `default` fits a text label. */
  size?: "icon" | "default" | "sm";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useDismiss({ open, onClose: () => setOpen(false), containerRef, triggerRef });

  useEffect(() => {
    if (open)
      menuRef.current
        ?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')
        ?.focus();
  }, [open]);

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(buttonVariants({ variant, size }))}
      >
        {triggerContent}
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className={cn(
            "border-border bg-popover text-popover-foreground rounded-panel absolute top-full z-50 mt-2 min-w-52 border p-1.5 shadow-xl",
            align === "end" ? "right-0" : "left-0",
          )}
          onKeyDown={(event) => {
            if (event.key === "Tab") {
              setOpen(false);
              return;
            }
            handleRovingKeyDown(event, {
              itemSelector: '[role="menuitem"]',
              orientation: "vertical",
            });
          }}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={item.disabled}
              data-disabled={item.disabled ? "true" : undefined}
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
                item.onSelect();
              }}
              className={cn(
                "hover:bg-muted focus-visible:bg-muted focus-visible:ring-ring rounded-control flex min-h-11 w-full flex-col items-start justify-center px-3 text-left text-sm outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50",
                item.destructive && "text-destructive",
              )}
            >
              <span className="font-medium">{item.label}</span>
              {item.disabled && item.disabledReason ? (
                <span className="text-muted-foreground text-xs">
                  {item.disabledReason}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
