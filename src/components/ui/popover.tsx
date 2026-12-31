"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Closes a floating panel on Escape (restoring focus to its trigger) and on a
 * pointer press outside it. Shared by Popover and Menu.
 */
export function useDismiss(options: {
  open: boolean;
  onClose: () => void;
  containerRef: React.RefObject<HTMLElement | null>;
  triggerRef: React.RefObject<HTMLElement | null>;
}) {
  const { open, onClose, containerRef, triggerRef } = options;
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      )
        onClose();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, containerRef, triggerRef]);
}

/**
 * A small non-modal panel anchored to a button (filters, Columns chooser,
 * date picker shells). Not modal: focus is not trapped, Tab leaves and the
 * panel stays until Escape / outside press / the trigger toggles it. Use
 * `Dialog` or `Sheet` for anything that must block the page.
 */
export function Popover({
  label,
  triggerContent,
  children,
  align = "start",
  variant = "secondary",
  className,
  panelClassName,
  open: controlledOpen,
  onOpenChange,
}: {
  label: string;
  triggerContent: ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  variant?: "default" | "secondary" | "ghost" | "outline";
  className?: string;
  panelClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setInnerOpen(next);
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange],
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useDismiss({
    open,
    onClose: () => setOpen(false),
    containerRef,
    triggerRef,
  });

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        aria-label={label}
        onClick={() => setOpen(!open)}
        className={cn(buttonVariants({ variant }))}
      >
        {triggerContent}
      </button>
      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label={label}
          className={cn(
            "border-border bg-popover text-popover-foreground rounded-panel absolute top-full z-50 mt-2 min-w-56 border p-3 shadow-xl",
            align === "end" ? "right-0" : "left-0",
            panelClassName,
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
