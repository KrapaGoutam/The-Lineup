/**
 * V2.0.15: visible loading state for the workspace segment. The shell used to
 * render `null` while the server load ran, so a slow load looked like a blank
 * page. Static markup only: no data, no client JavaScript.
 *
 * Deliberately NOT at the app root: a root loading boundary turns the `/`
 * server redirect into a streamed 200 plus a client redirect, which hydrates
 * the whole app twice (measured on hosted DEV: 36 vs 16 script requests).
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
