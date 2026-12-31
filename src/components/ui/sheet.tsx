"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { useNativeDialog } from "@/components/ui/use-native-dialog";
import { cn } from "@/lib/utils";

/**
 * Side drawer (desktop / tablet) or bottom sheet (mobile), built on the same
 * native `<dialog>` + focus behaviour as `Dialog` (modal, focus trapped,
 * Escape closes, focus restored). `busy` blocks every dismissal route so an
 * in-flight save is never abandoned. Modules decide `side` per breakpoint
 * (e.g. `side={isMobile ? "bottom" : "right"}`); no media-query logic here.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  side = "right",
  children,
  className,
  initialFocus,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  side?: "right" | "bottom";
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
      data-side={side}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        if (busy) return;
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !busy) onClose();
      }}
      className={cn(
        "text-foreground border-border bg-card overflow-y-auto border p-0 shadow-2xl backdrop:bg-black/50",
        side === "right"
          ? "rounded-l-dialog mr-0 ml-auto h-dvh max-h-dvh w-[min(92vw,28rem)]"
          : "rounded-t-dialog mt-auto mb-0 max-h-[90dvh] w-full max-w-none",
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
