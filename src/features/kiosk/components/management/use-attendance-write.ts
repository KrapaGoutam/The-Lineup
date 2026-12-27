"use client";

import * as React from "react";
import {
  kioskAttendanceWriteAction,
  type KioskAttendanceWriteInput,
} from "../../actions/kiosk-management-attendance-actions";
import { newBatchKey } from "./local-time";

type WriteBody = Omit<KioskAttendanceWriteInput, "batchKey">;

/**
 * Submits one all-or-nothing attendance change. The batch key is reused only when the very
 * same payload is submitted again (a retry), so a retry replays instead of duplicating,
 * while a changed payload always gets a fresh key.
 */
export function useAttendanceWrite(opts: {
  onSaved: () => void;
  onExpired: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState("");
  const last = React.useRef<{ body: string; key: string } | null>(null);
  const busy = React.useRef(false);

  const submit = React.useCallback(
    async (body: WriteBody): Promise<boolean> => {
      if (busy.current) return false;
      busy.current = true;
      setPending(true);
      setError("");
      const serialized = JSON.stringify(body);
      const key =
        last.current?.body === serialized ? last.current.key : newBatchKey();
      last.current = { body: serialized, key };
      try {
        const result = await kioskAttendanceWriteAction({
          ...body,
          batchKey: key,
        });
        if (result.ok) {
          last.current = null;
          opts.onSaved();
          return true;
        }
        if (result.code === "session_expired") opts.onExpired();
        else setError(result.error);
        return false;
      } catch {
        setError("Attendance service unavailable. Try again.");
        return false;
      } finally {
        busy.current = false;
        setPending(false);
      }
    },
    [opts],
  );

  return { submit, pending, error, clearError: () => setError("") };
}
