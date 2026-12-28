"use client";

/** V2.0.15: last-resort boundary (replaces the root layout, so it is self-contained). */
export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: 16,
        }}
      >
        <main data-testid="global-error" style={{ maxWidth: 420 }}>
          <h1 style={{ fontSize: 18 }}>Something went wrong</h1>
          <p role="alert">
            The application couldn&apos;t load. Nothing was changed.
          </p>
          <button
            type="button"
            onClick={retry}
            style={{ minHeight: 44, padding: "0 16px", marginRight: 8 }}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.replace("/")}
            style={{ minHeight: 44, padding: "0 16px" }}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
