/**
 * V2.0.15: visible loading state for the root segment. The shell's only
 * Suspense boundary used to render `null`, so a slow server load looked like a
 * blank page. Static markup only: no data, no client JavaScript.
 */
export default function RootLoading() {
  return (
    <main
      className="mx-auto flex min-h-dvh max-w-xl items-center justify-center p-4"
      data-testid="root-loading"
    >
      <p
        role="status"
        aria-live="polite"
        className="text-muted-foreground text-sm"
      >
        Loading…
      </p>
    </main>
  );
}
