"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";

import { AUTH_REQUEST_TIMEOUT_MS } from "@/lib/deadline";

export type BoundedRefresh = {
  /** Re-run the server render for this route. Ignored while one is already pending. */
  refresh: () => void;
  pending: boolean;
  /** The refresh did not settle within the deadline; offer Try again. */
  timedOut: boolean;
};

/**
 * V2.0.15 (F-01). `router.refresh()` returns nothing, so a refresh that never settles
 * left the user on an unchanged screen with no outcome. This runs it in a transition
 * (so `pending` is observable), refuses a duplicate while one is pending (until it times out), and flags
 * `timedOut` after `ms`. A late completion simply clears the flag: a refresh re-reads
 * state and is safe to repeat, so a timeout never implies anything was lost.
 */
export function useBoundedRefresh(
  ms: number = AUTH_REQUEST_TIMEOUT_MS,
): BoundedRefresh {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setTimedOut(true), ms);
    return () => window.clearTimeout(timer);
  }, [pending, ms]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!pending) setTimedOut(false);
  }, [pending]);

  const refresh = useCallback(() => {
    // A pending refresh blocks a duplicate, except after it has timed out (Try again).
    if (pending && !timedOut) return;
    setTimedOut(false);
    startTransition(() => router.refresh());
  }, [pending, timedOut, router]);

  return { refresh, pending, timedOut };
}
