"use client";

import { Button } from "@/components/ui/button";

/**
 * V2.0.15: root error boundary. Before this, an unexpected server or render
 * failure outside System Administration showed the framework default with no
 * way back except a manual browser refresh.
 */
export default function RootError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <main
      className="mx-auto flex min-h-dvh max-w-xl items-center justify-center p-4"
      data-testid="root-error"
    >
      <div className="border-border bg-card flex w-full flex-col gap-3 rounded-2xl border p-6">
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        <p role="alert" className="text-muted-foreground text-sm">
          We couldn&apos;t load this page. Nothing was changed. Try again, or
          reload to sign in again.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" className="min-h-11" onClick={retry}>
            Try again
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => window.location.replace("/")}
          >
            Reload
          </Button>
        </div>
      </div>
    </main>
  );
}
