"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { useNativeDialog } from "@/components/ui/use-native-dialog";
import { cn } from "@/lib/utils";

/**
 * Table Rotation Multi-View Upgrade 1.1 (multi-table): this repo has no
 * Dialog/Sheet/Popover primitive anywhere -- every existing component in
 * `components/ui/` wraps a plain native element (see button.tsx,
 * select.tsx), not a headless-UI library. This follows the same
 * convention: the native `<dialog>` element already provides a focus
 * trap, ESC-to-close, top-layer rendering, and default focus restoration
 * on close for free, with no new dependency. Responsive by default (see
 * className below) rather than a separate "Sheet" component for mobile --
 * there is nothing yet to be consistent with, and one component that
 * degrades to near-full-screen on small viewports is the smaller
 * surface area.
 *
 * V2.0.16 Phase 3 (design-system correction #5), two additive props:
 * - `initialFocus`: a CSS selector inside the dialog that receives focus
 *   when it opens (confirmations point it at the SAFE choice, e.g. Cancel).
 *   Without it the browser focuses the first focusable element.
 * - `busy`: a save is in progress. Escape, the backdrop and the Close
 *   button are ignored so a request is never abandoned half-way; callers
 *   also disable their own action buttons while busy.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
  initialFocus,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  initialFocus?: string;
  busy?: boolean;
}) {
  const ref = useNativeDialog(open, initialFocus);
  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      aria-busy={busy || undefined}
      onClose={onClose}
      onCancel={(event) => {
        // The browser's default ESC handling already closes the native
        // element; this just syncs the caller's `open` state to match.
        event.preventDefault();
        if (busy) return;
        onClose();
      }}
      onClick={(event) => {
        // A native <dialog> box always covers the viewport once open --
        // a click lands directly on it (not a child) only when it hit
        // the backdrop area.
        if (event.target === ref.current && !busy) onClose();
      }}
      className={cn(
        "text-foreground border-border bg-card rounded-dialog m-auto max-h-[90vh] w-[95vw] max-w-[min(92vw,32rem)] overflow-y-auto border p-0 shadow-2xl backdrop:bg-black/50 sm:w-[min(92vw,32rem)]",
        className,
      )}
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
            {description ? (
              <p
                id={descriptionId}
                className="text-muted-foreground mt-1 text-sm"
              >
                {description}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="shrink-0"
          >
            <span aria-hidden="true">×</span>
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
