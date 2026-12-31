import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Shared data table. Native table semantics are kept (no ARIA grid): a
 * required visible/sr-only `caption`, `scope="col"` headers, tabular numerals
 * for money/counts via `align="right"` cells. The wrapper scrolls horizontally
 * on narrow screens instead of breaking the page layout, and is focusable so
 * keyboard users can scroll it.
 */
export function Table({
  caption,
  captionHidden = false,
  className,
  wrapperClassName,
  children,
  ...props
}: Omit<React.ComponentProps<"table">, "children"> & {
  caption: string;
  captionHidden?: boolean;
  wrapperClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={captionHidden ? caption : undefined}
      tabIndex={0}
      className={cn(
        "border-border bg-card focus-visible:ring-ring rounded-table overflow-x-auto border outline-none focus-visible:ring-2",
        wrapperClassName,
      )}
    >
      <table
        className={cn("w-full border-collapse text-left text-sm", className)}
        {...props}
      >
        <caption
          className={cn(
            captionHidden
              ? "sr-only"
              : "text-muted-foreground px-4 py-3 text-left text-xs font-semibold tracking-wide uppercase",
          )}
        >
          {caption}
        </caption>
        {children}
      </table>
    </div>
  );
}

export function TableHeader({
  className,
  ...props
}: React.ComponentProps<"thead">) {
  return (
    <thead
      className={cn("bg-inset text-muted-foreground text-xs", className)}
      {...props}
    />
  );
}

export function TableBody({
  className,
  ...props
}: React.ComponentProps<"tbody">) {
  return (
    <tbody className={cn("divide-border divide-y", className)} {...props} />
  );
}

export function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      className={cn("hover:bg-muted/50 aria-selected:bg-accent", className)}
      {...props}
    />
  );
}

export function TableHead({
  className,
  align,
  ...props
}: React.ComponentProps<"th"> & { align?: "left" | "right" | "center" }) {
  return (
    <th
      scope="col"
      className={cn(
        "px-4 py-2.5 font-semibold whitespace-nowrap",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({
  className,
  align,
  ...props
}: React.ComponentProps<"td"> & { align?: "left" | "right" | "center" }) {
  return (
    <td
      className={cn(
        "px-4 py-3 align-middle",
        align === "right" && "text-right font-mono tabular-nums",
        align === "center" && "text-center",
        className,
      )}
      {...props}
    />
  );
}
