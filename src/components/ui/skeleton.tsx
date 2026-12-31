import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Decorative placeholder block. Always wrap groups in `LoadingRegion`. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("bg-muted rounded-cell animate-pulse", className)}
    />
  );
}

/**
 * Announces a loading area once (`role="status"`, polite) and marks it busy.
 * The global reduced-motion rule in globals.css stops the pulse.
 */
export function LoadingRegion({
  label = "Loading",
  children,
  className,
}: {
  label?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
