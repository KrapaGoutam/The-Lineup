"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Coffee,
  FileText,
  LogOut,
  Play,
  RotateCcw,
  Square,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { KioskActiveContext } from "../domain/kiosk-device";
import type { KioskEmployeeSessionState } from "./kiosk-app";
import {
  kioskBreakEndAction,
  kioskBreakStartAction,
  kioskClearSessionAction,
  kioskClockInAction,
  kioskClockOutAction,
  kioskGetActiveStatusAction,
} from "../actions/kiosk-clock-actions";
import type { AttendanceSessionModel } from "@/features/attendance/domain/attendance-session";
import type { ClockOperationResponse } from "@/features/attendance/data/native-attendance-data";
import { KioskReportDialog } from "./kiosk-report-dialog";
import {
  CLOCK_OUT_CONFIRM_INITIAL,
  clockOutConfirmReducer,
  newClockOutIdempotencyKey,
} from "../domain/clock-out-confirm";

export interface KioskAttendanceScreenProps {
  readonly context: KioskActiveContext;
  readonly employee: KioskEmployeeSessionState;
  readonly onFinished: () => void;
  readonly onDeviceRevoked?: () => void;
}

const INACTIVITY_TIMEOUT_SECONDS = 45;

function formatElapsed(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

export function KioskAttendanceScreen({
  context,
  employee,
  onFinished,
  onDeviceRevoked,
}: KioskAttendanceScreenProps) {
  const [activeSession, setActiveSession] =
    React.useState<AttendanceSessionModel | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [actionInProgress, setActionInProgress] =
    React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);
  const [lastResult, setLastResult] = React.useState<{
    readonly action: "clock_in" | "clock_out" | "break_start" | "break_end";
    readonly data: ClockOperationResponse;
  } | null>(null);

  // Inactivity countdown
  const [secondsRemaining, setSecondsRemaining] = React.useState<number>(
    INACTIVITY_TIMEOUT_SECONDS,
  );
  const [isReportOpen, setIsReportOpen] = React.useState<boolean>(false);

  const handleFinish = React.useCallback(async () => {
    try {
      await kioskClearSessionAction();
    } catch {
      // Ignore cleanup error
    } finally {
      onFinished();
    }
  }, [onFinished]);

  // Reset inactivity countdown on any user interaction
  const resetInactivity = React.useCallback(() => {
    setSecondsRemaining(INACTIVITY_TIMEOUT_SECONDS);
  }, []);

  React.useEffect(() => {
    const handleActivity = () => resetInactivity();
    window.addEventListener("pointerdown", handleActivity);
    window.addEventListener("keydown", handleActivity);
    return () => {
      window.removeEventListener("pointerdown", handleActivity);
      window.removeEventListener("keydown", handleActivity);
    };
  }, [resetInactivity]);

  // Handle auto-finish on inactivity (unless report dialog is open)
  React.useEffect(() => {
    if (isReportOpen) return;

    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          void handleFinish();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isReportOpen, handleFinish]);

  // Auto-finish timer (5s) after a successful clock operation
  React.useEffect(() => {
    if (!lastResult) return;
    const timer = setTimeout(() => {
      void handleFinish();
    }, 5000);
    return () => clearTimeout(timer);
  }, [lastResult, handleFinish]);

  // Load current session status on mount
  const refreshStatus = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await kioskGetActiveStatusAction();
      if (!res.ok) {
        if (res.code === "device_revoked" || res.code === "device_unpaired") {
          onDeviceRevoked?.();
          return;
        }
        if (res.code === "session_expired") {
          onFinished();
          return;
        }
        setError(res.error);
      } else {
        setActiveSession(res.data.currentSession);
      }
    } catch (err: unknown) {
      console.error("refreshStatus error", err);
      setError("Failed to fetch current attendance status.");
    } finally {
      setIsLoading(false);
    }
  }, [onDeviceRevoked, onFinished]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshStatus();
  }, [refreshStatus]);

  // Live elapsed time counter if currently clocked in
  const [elapsedSeconds, setElapsedSeconds] = React.useState<number>(0);

  React.useEffect(() => {
    if (!activeSession?.clockInAt || activeSession.status === "completed") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setElapsedSeconds(0);
      return;
    }

    const clockInTime = new Date(activeSession.clockInAt).getTime();
    const updateElapsed = () => {
      const now = Date.now();
      const elapsed = Math.max(0, Math.floor((now - clockInTime) / 1000));
      setElapsedSeconds(elapsed);
    };

    updateElapsed();
    const timer = setInterval(updateElapsed, 1000);
    return () => clearInterval(timer);
  }, [activeSession]);

  const handleClockIn = async () => {
    resetInactivity();
    setActionInProgress(true);
    setError(null);
    try {
      const idempotencyKey = `kiosk-in-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const res = await kioskClockInAction({ idempotencyKey });
      if (!res.ok) {
        setError(res.error);
      } else {
        setLastResult({ action: "clock_in", data: res.data });
        await refreshStatus();
      }
    } catch (err: unknown) {
      console.error("handleClockIn error", err);
      setError("Unexpected error during clock-in.");
    } finally {
      setActionInProgress(false);
    }
  };

  // Inline Clock Out confirmation (Phase 4D). One idempotency key per
  // confirmation attempt; the synchronous ref guard stops a double tap that
  // lands before React flushes the "submitting" state.
  const [confirmState, dispatchConfirm] = React.useReducer(
    clockOutConfirmReducer,
    CLOCK_OUT_CONFIRM_INITIAL,
  );
  const clockOutInFlight = React.useRef(false);

  const handleRequestClockOut = () => {
    resetInactivity();
    setError(null);
    dispatchConfirm({
      type: "request",
      idempotencyKey: newClockOutIdempotencyKey(),
    });
  };

  const handleCancelClockOut = () => {
    resetInactivity();
    dispatchConfirm({ type: "cancel" });
  };

  const handleConfirmClockOut = async () => {
    resetInactivity();
    if (clockOutInFlight.current) return;
    const key = confirmState.idempotencyKey;
    if (
      !key ||
      (confirmState.phase !== "confirming" && confirmState.phase !== "failed")
    )
      return;
    clockOutInFlight.current = true;
    dispatchConfirm({ type: "submit" });
    setActionInProgress(true);
    try {
      const res = await kioskClockOutAction({ idempotencyKey: key });
      if (!res.ok) {
        dispatchConfirm({ type: "failed", error: res.error });
      } else {
        dispatchConfirm({ type: "succeeded" });
        setLastResult({ action: "clock_out", data: res.data });
        await refreshStatus();
      }
    } catch (err: unknown) {
      console.error("handleClockOut error", err);
      dispatchConfirm({
        type: "failed",
        error: "Clock out wasn't recorded. You are still clocked in.",
      });
    } finally {
      clockOutInFlight.current = false;
      setActionInProgress(false);
    }
  };

  const handleBreakStart = async () => {
    resetInactivity();
    dispatchConfirm({ type: "cancel" });
    setActionInProgress(true);
    setError(null);
    try {
      const res = await kioskBreakStartAction();
      if (!res.ok) {
        setError(res.error);
      } else {
        setLastResult({ action: "break_start", data: res.data });
        await refreshStatus();
      }
    } catch (err: unknown) {
      console.error("handleBreakStart error", err);
      setError("Failed to start break.");
    } finally {
      setActionInProgress(false);
    }
  };

  const handleBreakEnd = async () => {
    resetInactivity();
    dispatchConfirm({ type: "cancel" });
    setActionInProgress(true);
    setError(null);
    try {
      const res = await kioskBreakEndAction();
      if (!res.ok) {
        setError(res.error);
      } else {
        setLastResult({ action: "break_end", data: res.data });
        await refreshStatus();
      }
    } catch (err: unknown) {
      console.error("handleBreakEnd error", err);
      setError("Failed to end break.");
    } finally {
      setActionInProgress(false);
    }
  };

  const isClockedIn =
    activeSession !== null && activeSession.status !== "completed";
  const isOnBreak = activeSession?.status === "on_break";
  const confirmOpen = confirmState.phase !== "idle";
  const confirmBusy = confirmState.phase === "submitting";
  const busy = actionInProgress || isLoading;

  // Safe default focus when the confirm step opens: Cancel, never Confirm.
  const confirmRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (confirmState.phase === "confirming")
      confirmRef.current
        ?.querySelector<HTMLButtonElement>(
          "[data-testid=clock-out-cancel-button]",
        )
        ?.focus();
  }, [confirmState.phase]);

  // Leaving the clocked-in state (e.g. status refresh) drops a stale confirm.
  React.useEffect(() => {
    if (!isClockedIn && !isLoading && !clockOutInFlight.current) {
      dispatchConfirm({ type: "cancel" });
    }
  }, [isClockedIn, isLoading]);

  const [clock, setClock] = React.useState<string>("");
  React.useEffect(() => {
    const tick = () =>
      setClock(
        new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
      );
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, []);

  const statusTone = isOnBreak
    ? "border-amber-400/70 text-amber-300"
    : isClockedIn
      ? "border-emerald-400/70 text-emerald-300"
      : "border-white/20 text-[#aaa7a1]";

  return (
    <div
      data-testid="kiosk-attendance-screen"
      className="flex min-h-dvh w-full flex-col bg-[#0f0e0c] text-[#f6f3ed] selection:bg-[#f2a65a]/30 print:min-h-0 print:bg-white print:p-0"
    >
      {/* Top Employee Context Header */}
      <header className="relative z-10 flex w-full items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-7 sm:py-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#f2a65a]/30 bg-[#1c140d] text-[#f2a65a] sm:flex">
            <User className="h-6 w-6" aria-hidden />
          </div>
          <div className="min-w-0">
            <h1 className="truncate font-serif text-xl font-bold tracking-tight text-[#f6f3ed] sm:text-2xl">
              {employee.displayName}
            </h1>
            <p className="truncate text-xs text-[#aaa7a1] sm:text-sm">
              {context.organizationName} • {context.locationName}
              {clock ? (
                <span className="ml-1.5 font-mono text-[#aaa7a1]/80">
                  · {clock}
                </span>
              ) : null}
            </p>
          </div>
        </div>

        {/* Timeout Counter and Exit Button */}
        <div className="flex shrink-0 items-center gap-3">
          <div
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#1b1b1e] px-3 py-1.5 font-mono text-xs text-[#aaa7a1]"
            title="Seconds until this station signs out"
          >
            <Clock className="h-3.5 w-3.5 text-[#f2a65a]" aria-hidden />
            <span data-testid="inactivity-countdown">{secondsRemaining}s</span>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleFinish}
            className="h-12 min-w-[5.5rem] rounded-xl border-white/15 px-5 text-base font-semibold hover:bg-white/5"
            data-testid="finish-button"
          >
            <LogOut className="mr-1.5 h-4 w-4" aria-hidden />
            Finish
          </Button>
        </div>
      </header>

      {/* print:hidden - the only printable surface is the report dialog (a
          sibling below); the status card and actions must never print. */}
      <main className="relative z-10 flex w-full flex-1 items-center justify-center px-4 py-5 sm:px-8 sm:py-8 print:hidden [@media(max-height:480px)]:py-3">
        <div className="flex w-full max-w-5xl flex-col gap-4">
          {error && (
            <div
              className="flex w-full items-center gap-2 rounded-xl border border-red-500/30 bg-red-950/40 p-4 text-sm text-red-300"
              role="alert"
              data-testid="attendance-error-alert"
            >
              <AlertCircle
                className="h-5 w-5 shrink-0 text-red-400"
                aria-hidden
              />
              <p className="flex-1">{error}</p>
            </div>
          )}

          {lastResult ? (
            <div
              className="mx-auto flex w-full max-w-xl flex-col items-center rounded-2xl border border-[#f2a65a]/40 bg-[#16140f] p-6 text-center shadow-2xl sm:p-8"
              data-testid="success-confirmation"
            >
              <div className="mb-3 flex items-center gap-2 rounded-full border-2 border-emerald-400/70 px-4 py-1 text-sm font-bold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                Recorded
              </div>

              <h2 className="font-serif text-2xl font-bold tracking-tight text-[#f6f3ed] sm:text-3xl">
                {lastResult.action === "clock_in" && "Successfully Clocked In!"}
                {lastResult.action === "clock_out" &&
                  "Successfully Clocked Out!"}
                {lastResult.action === "break_start" && "Break Started"}
                {lastResult.action === "break_end" && "Break Ended"}
              </h2>

              <p className="mt-2 text-sm text-[#aaa7a1]">
                {lastResult.action === "clock_in" &&
                  `Recorded at ${lastResult.data.clockInAt ? new Date(lastResult.data.clockInAt).toLocaleTimeString() : "just now"}`}
                {lastResult.action === "clock_out" &&
                  `Recorded at ${lastResult.data.clockOutAt ? new Date(lastResult.data.clockOutAt).toLocaleTimeString() : "just now"}`}
                {lastResult.action === "break_start" && "Enjoy your break."}
                {lastResult.action === "break_end" && "Welcome back."}
              </p>

              {lastResult.action === "clock_out" &&
                lastResult.data.grossElapsedSeconds && (
                  <div className="mt-4 text-center">
                    <span className="text-xs text-[#aaa7a1]">
                      Total Shift Duration
                    </span>
                    <p className="mt-0.5 font-mono text-4xl font-bold text-[#f2a65a]">
                      {formatElapsed(lastResult.data.grossElapsedSeconds)}
                    </p>
                  </div>
                )}

              <p className="mt-5 text-xs text-[#aaa7a1]/70">
                Returning to station keypad in 5 seconds...
              </p>

              <Button
                type="button"
                onClick={handleFinish}
                className="mt-4 h-14 w-full max-w-md rounded-xl bg-[#f2a65a] text-lg font-semibold text-[#1c1007] shadow-lg shadow-[#f2a65a]/20 hover:bg-[#e09244]"
                data-testid="success-done-button"
              >
                Done
              </Button>
            </div>
          ) : (
            <div className="mx-auto grid w-full max-w-xl items-center gap-5 lg:max-w-5xl lg:grid-cols-2 lg:gap-10 sm:landscape:max-w-5xl sm:landscape:grid-cols-2 sm:landscape:gap-8">
              {/* Status Card */}
              <div className="flex w-full flex-col items-center rounded-2xl border border-white/10 bg-[#16140f] p-5 text-center sm:p-7 [@media(max-height:480px)]:p-3">
                <span className="text-xs font-semibold tracking-wider text-[#aaa7a1] uppercase">
                  Current status
                </span>

                <div className="mt-2.5">
                  <span
                    className={`inline-flex items-center gap-2 rounded-full border-2 px-4 py-1.5 text-base font-bold ${statusTone}`}
                    data-testid="current-status-badge"
                  >
                    <span
                      aria-hidden
                      className="h-2.5 w-2.5 rounded-full bg-current"
                    />
                    {isOnBreak
                      ? "On Break"
                      : isClockedIn
                        ? "Clocked In"
                        : "Not Clocked In"}
                  </span>
                </div>

                {isClockedIn && (
                  <div className="mt-4 flex flex-col items-center">
                    <span className="text-xs text-[#aaa7a1]">
                      Shift Time Elapsed
                    </span>
                    <div
                      className="mt-1 font-mono text-4xl font-bold text-[#f2a65a] tabular-nums sm:text-5xl [@media(max-height:480px)]:text-4xl"
                      data-testid="shift-elapsed-time"
                    >
                      {formatElapsed(elapsedSeconds)}
                    </div>
                    {activeSession?.clockInAt && (
                      <span className="mt-2 text-sm text-[#f6f3ed]">
                        Clocked in at{" "}
                        {new Date(activeSession.clockInAt).toLocaleTimeString(
                          [],
                          { hour: "2-digit", minute: "2-digit" },
                        )}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Primary Action Buttons */}
              <div className="flex w-full flex-col gap-3">
                {!isClockedIn ? (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={handleClockIn}
                    className="h-24 w-full rounded-2xl bg-emerald-600 text-2xl font-bold text-white shadow-lg shadow-emerald-900/30 transition hover:bg-emerald-500 active:scale-[0.98] [@media(max-height:480px)]:h-16"
                    data-testid="clock-in-button"
                  >
                    <Play className="mr-2 h-7 w-7 fill-current" aria-hidden />
                    Clock In
                  </Button>
                ) : (
                  <>
                    {isOnBreak ? (
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={handleBreakEnd}
                        className="h-24 w-full rounded-2xl bg-[#f2a65a] text-2xl font-bold text-[#1c1007] hover:bg-[#e09244] active:scale-[0.98] [@media(max-height:480px)]:h-16"
                        data-testid="end-break-button"
                      >
                        <RotateCcw className="mr-2 h-6 w-6" aria-hidden />
                        End Break
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={handleBreakStart}
                        className="h-24 w-full rounded-2xl border-white/15 bg-[#16140f] text-2xl font-semibold text-[#f6f3ed] hover:bg-[#252329] active:scale-[0.98] [@media(max-height:480px)]:h-16"
                        data-testid="start-break-button"
                      >
                        <Coffee
                          className="mr-2 h-6 w-6 text-[#f2a65a]"
                          aria-hidden
                        />
                        Start Break
                      </Button>
                    )}
                  </>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    resetInactivity();
                    setIsReportOpen(true);
                  }}
                  className="h-16 w-full rounded-xl border border-white/15 bg-[#16140f] px-3 text-base font-semibold whitespace-nowrap text-[#f6f3ed] hover:bg-white/5 lg:text-lg [@media(max-height:480px)]:h-12"
                  data-testid="view-timesheet-button"
                >
                  <FileText className="mr-2 h-5 w-5" aria-hidden />
                  My Attendance Timesheet
                </Button>

                {isClockedIn && (
                  <div className="mt-1 border-t border-dashed border-white/20 pt-4">
                    {!confirmOpen ? (
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={handleRequestClockOut}
                        className="h-24 w-full rounded-2xl bg-red-700 text-2xl font-bold text-white shadow-lg shadow-red-900/30 transition hover:bg-red-600 active:scale-[0.98] [@media(max-height:480px)]:h-16"
                        data-testid="clock-out-button"
                      >
                        <Square
                          className="mr-2 h-6 w-6 fill-current"
                          aria-hidden
                        />
                        Clock Out
                      </Button>
                    ) : (
                      <div
                        ref={confirmRef}
                        role="group"
                        aria-label="Confirm clock out"
                        aria-busy={confirmBusy}
                        className="flex flex-col gap-3 rounded-2xl border-2 border-red-400/70 bg-[#0f0e0c] p-3"
                        data-testid="clock-out-confirm"
                      >
                        {confirmState.phase === "failed" &&
                        confirmState.error ? (
                          <div
                            role="alert"
                            className="flex items-start gap-2 rounded-lg bg-red-950/60 p-3 text-sm text-red-300"
                            data-testid="clock-out-confirm-error"
                          >
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0"
                              aria-hidden
                            />
                            <span>{confirmState.error}</span>
                          </div>
                        ) : null}
                        <p className="text-center text-lg font-bold">
                          {confirmBusy
                            ? "Recording clock out…"
                            : "End your shift now?"}
                        </p>
                        <div className="flex gap-3">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={confirmBusy}
                            onClick={handleCancelClockOut}
                            className="h-20 min-w-0 flex-[1] rounded-xl border-white/20 px-2 text-base font-semibold lg:text-xl [@media(max-height:480px)]:h-14"
                            data-testid="clock-out-cancel-button"
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            disabled={confirmBusy}
                            onClick={handleConfirmClockOut}
                            className="h-20 min-w-0 flex-[2] rounded-xl bg-red-700 px-2 text-base font-bold whitespace-nowrap text-white hover:bg-red-600 lg:text-xl [@media(max-height:480px)]:h-14"
                            data-testid="clock-out-confirm-button"
                          >
                            <Square
                              className="mr-2 hidden h-5 w-5 fill-current lg:block"
                              aria-hidden
                            />
                            {confirmState.phase === "failed"
                              ? "Try again"
                              : "Confirm clock out"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="relative z-10 px-4 pb-4 text-center text-xs text-[#aaa7a1]/80 print:hidden">
        <p>
          Always press Finish when done to protect your station account privacy.
        </p>
      </footer>

      {/* Monthly Attendance Report Dialog */}
      <KioskReportDialog
        open={isReportOpen}
        onClose={() => {
          resetInactivity();
          setIsReportOpen(false);
        }}
        context={context}
        employee={employee}
      />
    </div>
  );
}
