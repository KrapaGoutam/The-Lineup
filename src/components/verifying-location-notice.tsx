"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { LOADING_ESCAPE_MS } from "@/lib/deadline";

/**
 * Shown while the URL's location and the server-verified one disagree.
 *
 * V2.0.15: the wait is bounded. A soft reload is always offered; if the screen
 * is still up after the deadline, a hard reload of the bare route is offered
 * too (equivalent to the manual browser refresh that used to be the only way
 * out). Nothing here grants access; the server re-verifies on reload.
 */
export function VerifyingLocationNotice({
  onReload,
}: {
  onReload: () => void;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), LOADING_ESCAPE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <main
      className="grid min-h-dvh place-items-center p-4"
      data-testid="verifying-location"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <p role="status">
          {slow
            ? "This is taking longer than expected."
            : "Loading verified location…"}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="secondary" className="min-h-11" onClick={onReload}>
            Reload location
          </Button>
          {slow ? (
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => window.location.replace(window.location.pathname)}
            >
              Reload page
            </Button>
          ) : null}
        </div>
      </div>
    </main>
  );
}
