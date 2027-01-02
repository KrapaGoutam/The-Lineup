import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** "Nothing here yet" panel: what is empty, why, and the one next action. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-border bg-card rounded-panel flex flex-col items-center gap-3 border border-dashed px-6 py-10 text-center",
        className,
      )}
    >
      {icon ? (
        <span
          aria-hidden="true"
          className="text-muted-foreground [&_svg]:size-8"
        >
          {icon}
        </span>
      ) : null}
      <h3 className="text-base font-semibold">{title}</h3>
      {description ? (
        <p className="text-muted-foreground max-w-prose text-sm">
          {description}
        </p>
      ) : null}
      {action}
    </div>
  );
}
