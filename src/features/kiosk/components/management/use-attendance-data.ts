"use client";

import * as React from "react";
import { kioskAttendanceReadAction } from "../../actions/kiosk-management-attendance-actions";
import type { AttendanceReadResult } from "../../data/kiosk-management-attendance";

export interface WorkspaceClock {
  readonly timeZone: string;
  readonly today: string;
}

const POLL_MS = 30_000;

/**
 * Loads attendance for the ACTIVE workspace. Switching workspace discards everything held
 * for the previous one. Background polling never extends the idle timer (interactive=false).
 */
export function useAttendanceData(locationId: string, onExpired: () => void) {
  const [clock, setClock] = React.useState<WorkspaceClock | null>(null);
  const [data, setData] = React.useState<AttendanceReadResult | null>(null);
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const range = React.useRef<{ from: string; to: string } | null>(null);
  const [wanted, setWanted] = React.useState<{
    from: string;
    to: string;
  } | null>(null);
  const seq = React.useRef(0);
  const expired = React.useRef(onExpired);
  React.useEffect(() => {
    expired.current = onExpired;
  }, [onExpired]);

  const run = React.useCallback(
    async (
      target: { from: string; to: string } | null,
      interactive: boolean,
    ) => {
      const id = ++seq.current;
      if (interactive) setLoading(true);
      try {
        const result = await kioskAttendanceReadAction({
          ...(target ?? {}),
          interactive,
        });
        if (id !== seq.current) return;
        if (!result.ok) {
          if (result.code === "session_expired") expired.current();
          else setError(result.error);
          return;
        }
        setError("");
        const value = result.data;
        if (value.available) {
          setClock({ timeZone: value.timeZone, today: value.today });
          // A probe only establishes the clock; the view then asks for its own range.
          if (target) setData(value);
        } else {
          setClock(null);
          setData(value);
        }
      } catch {
        if (id === seq.current) setError("Attendance service unavailable.");
      } finally {
        if (id === seq.current) setLoading(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    // The caller keys this hook's component by location, so state starts fresh per workspace.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial async load of an external system
    void run(null, true);
  }, [locationId, run]);

  const request = React.useCallback(
    (target: { from: string; to: string }) => {
      range.current = target;
      setWanted(target);
      void run(target, true);
    },
    [run],
  );

  const refresh = React.useCallback(
    (interactive = true) => {
      void run(range.current, interactive);
    },
    [run],
  );

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && range.current)
        void run(range.current, false);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [run]);

  const current =
    data &&
    data.available &&
    wanted &&
    data.from === wanted.from &&
    data.to === wanted.to
      ? data
      : null;

  return { clock, data, current, error, loading, request, refresh };
}
