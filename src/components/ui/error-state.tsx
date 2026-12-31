import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Failure panel with a bounded recovery action. `role="alert"` announces it
 * once. Never leave a failed load as an endless spinner: show this with a
 * retry (the V2.0.15 recovery rule).
 */
export function ErrorState({
  title = "Something went wrong",
  description,
  onRetry,
  retryLabel = "Try again",
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "border-destructive/40 bg-card rounded-panel flex flex-col items-center gap-3 border px-6 py-10 text-center",
        className,
      )}
    >
      <h3 className="text-base font-semibold">{title}</h3>
      {description ? (
        <p className="text-muted-foreground max-w-prose text-sm">
          {description}
        </p>
      ) : null}
      {onRetry ? (
        <Button type="button" variant="secondary" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
