"use client";

import * as React from "react";
import { kioskManagementBeginAction } from "../actions/kiosk-management-actions";
import { AlertCircle, Clock, Loader2, Tablet } from "lucide-react";
import type { KioskActiveContext } from "../domain/kiosk-device";
import { kioskAuthenticatePinAction } from "../actions/kiosk-clock-actions";
import type { KioskEmployeeSessionState } from "./kiosk-app";

const subscribeHydration = () => () => {};

export interface KioskHomeScreenProps {
  readonly context: KioskActiveContext;
  readonly onAuthenticated: (session: KioskEmployeeSessionState) => void;
  readonly onDeviceRevoked?: () => void;
}

export function KioskHomeScreen({
  context,
  onAuthenticated,
  onDeviceRevoked,
}: KioskHomeScreenProps) {
  const hydrated = React.useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
  const [pin, setPin] = React.useState<string>("");
  // Mirror of `pin` that updates synchronously, so two taps that land before
  // React re-renders (fast typing, slow tablets) are never dropped.
  const pinRef = React.useRef<string>("");
  const commitPin = React.useCallback((next: string) => {
    pinRef.current = next;
    setPin(next);
  }, []);
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState<boolean>(false);
  const [isShaking, setIsShaking] = React.useState<boolean>(false);
  const [currentTime, setCurrentTime] = React.useState<Date>(() => new Date());

  // Live ticking clock in location timezone
  React.useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedTime = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: context.timeZone,
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }).format(currentTime);
    } catch {
      return currentTime.toLocaleTimeString();
    }
  }, [currentTime, context.timeZone]);

  const formattedDate = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: context.timeZone,
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(currentTime);
    } catch {
      return currentTime.toLocaleDateString();
    }
  }, [currentTime, context.timeZone]);

  const triggerShake = React.useCallback(() => {
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 500);
  }, []);

  const handleAuthenticate = React.useCallback(
    async (rawPin: string) => {
      if (rawPin.length !== 4) return;
      setError(null);
      setIsSubmitting(true);

      try {
        const res = await kioskAuthenticatePinAction({ pin: rawPin });
        if (!res.ok) {
          if (res.code === "device_revoked" || res.code === "device_unpaired") {
            onDeviceRevoked?.();
            return;
          }
          setError(res.error);
          triggerShake();
          commitPin("");
          setIsSubmitting(false);
          return;
        }

        // Authentication succeeded
        onAuthenticated({
          profileId: res.data.employee.profileId,
          displayName: res.data.employee.displayName,
          locationId: res.data.employee.locationId,
          organizationId: res.data.employee.organizationId,
          roles: res.data.employee.roles,
        });
      } catch (err: unknown) {
        console.error("kiosk PIN auth error", err);
        setError("Failed to verify PIN. Please try again.");
        triggerShake();
        commitPin("");
        setIsSubmitting(false);
      }
    },
    [onAuthenticated, onDeviceRevoked, triggerShake, commitPin],
  );

  const handleDigit = React.useCallback(
    (digit: string) => {
      if (isSubmitting) return;
      setError(null);
      if (pinRef.current.length < 4) {
        const nextPin = pinRef.current + digit;
        commitPin(nextPin);
        if (nextPin.length === 4) {
          void handleAuthenticate(nextPin);
        }
      }
    },
    [isSubmitting, handleAuthenticate, commitPin],
  );

  const handleBackspace = React.useCallback(() => {
    if (isSubmitting) return;
    setError(null);
    commitPin(pinRef.current.slice(0, -1));
  }, [isSubmitting, commitPin]);

  const handleClear = React.useCallback(() => {
    if (isSubmitting) return;
    setError(null);
    commitPin("");
  }, [isSubmitting, commitPin]);

  // Physical keyboard listener
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isSubmitting) return;

      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        handleDigit(e.key);
        return;
      }

      if (e.key === "Backspace") {
        e.preventDefault();
        handleBackspace();
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        handleClear();
        return;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSubmitting, handleDigit, handleBackspace, handleClear]);

  const keyBase =
    "flex items-center justify-center rounded-2xl border border-white/10 bg-[#16140f] text-3xl font-semibold text-[#f6f3ed] transition hover:border-[#f2a65a]/40 hover:bg-[#1f1c16] focus-visible:ring-2 focus-visible:ring-[#f2a65a]/60 focus-visible:outline-none active:scale-95 disabled:opacity-40 h-[4.5rem] sm:h-20 landscape:h-[4.25rem] sm:landscape:h-20";
  const utilBase =
    "flex items-center justify-center rounded-2xl border border-white/10 bg-[#16140f] text-base font-semibold text-[#f6f3ed] transition hover:bg-[#1f1c16] focus-visible:ring-2 focus-visible:ring-[#f2a65a]/60 focus-visible:outline-none active:scale-95 disabled:opacity-30 h-[4.5rem] sm:h-20 landscape:h-[4.25rem] sm:landscape:h-20";

  return (
    <div className="flex min-h-dvh w-full flex-col bg-[#0f0e0c] text-[#f6f3ed] selection:bg-[#f2a65a]/30">
      {/* Top Station Header */}
      <header className="relative z-10 flex w-full items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-7 sm:py-4">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-serif text-xl font-bold tracking-tight text-[#f6f3ed] sm:text-2xl">
              {context.organizationName}
            </span>
            <span className="text-white/30" aria-hidden>
              |
            </span>
            <span className="truncate font-serif text-xl font-bold text-[#f6f3ed] sm:text-2xl">
              {context.locationName}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#aaa7a1]">
            <Tablet className="h-3.5 w-3.5 text-[#f2a65a]" aria-hidden />
            <span className="truncate">{context.deviceName}</span>
          </div>
        </div>

        {/* Live Clock Display in Location Timezone */}
        <div className="flex shrink-0 flex-col items-end text-right">
          <div className="flex items-center gap-1.5 font-mono text-2xl font-bold text-[#f6f3ed] tabular-nums sm:text-4xl">
            <Clock className="h-4 w-4 text-[#f2a65a] sm:hidden" aria-hidden />
            <span data-testid="live-clock-time" suppressHydrationWarning>
              {formattedTime}
            </span>
          </div>
          <span className="text-xs text-[#aaa7a1]" suppressHydrationWarning>
            {formattedDate}
          </span>
        </div>
      </header>

      <main className="relative z-10 flex w-full flex-1 items-center justify-center px-4 py-5 sm:px-8">
        <div className="mx-auto grid w-full max-w-md items-center gap-5 lg:max-w-4xl lg:grid-cols-2 lg:gap-12 sm:landscape:max-w-4xl sm:landscape:grid-cols-2 sm:landscape:gap-12">
          {/* Prompt, PIN boxes, status */}
          <div className="flex w-full flex-col items-center text-center">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-[#f6f3ed] sm:text-3xl">
              Enter Your 4-Digit PIN
            </h2>
            <p className="mt-1.5 text-sm text-[#aaa7a1]">
              Sign in to clock in, clock out, or review timesheets.
            </p>

            {/* PIN boxes (masked) */}
            <div
              className={`mt-5 flex items-center justify-center gap-3 ${
                isShaking ? "animate-bounce" : ""
              }`}
              data-testid="pin-dots-display"
            >
              {[0, 1, 2, 3].map((index) => {
                const isFilled = index < pin.length;
                const isCurrent = index === pin.length && !isSubmitting;
                return (
                  <div
                    key={index}
                    className={`flex h-14 w-14 items-center justify-center rounded-xl border-2 transition-all sm:h-16 sm:w-16 ${
                      isFilled
                        ? "border-[#f2a65a] bg-[#1f1810]"
                        : isCurrent
                          ? "border-[#f2a65a]/70 bg-[#16140f]"
                          : "border-white/20 bg-[#16140f]"
                    }`}
                    data-testid={`pin-dot-${index}`}
                    data-filled={isFilled ? "true" : "false"}
                  >
                    {isFilled ? (
                      <span className="h-3.5 w-3.5 rounded-full bg-[#f2a65a]" />
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex min-h-[3.25rem] w-full flex-col items-center justify-center">
              {error && (
                <div
                  className="flex w-full items-center gap-2 rounded-xl border border-red-500/30 bg-red-950/50 p-3 text-left text-sm font-semibold text-red-300"
                  role="alert"
                  data-testid="pin-error-alert"
                >
                  <AlertCircle
                    className="h-4 w-4 shrink-0 text-red-400"
                    aria-hidden
                  />
                  <p className="flex-1">{error}</p>
                </div>
              )}
              {isSubmitting && (
                <div
                  className="flex items-center gap-2 text-sm text-[#f2a65a]"
                  data-testid="pin-loading"
                >
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  <span>Verifying PIN...</span>
                </div>
              )}
            </div>

            <form action={kioskManagementBeginAction} className="mt-2">
              <button
                type="submit"
                disabled={!hydrated || isSubmitting}
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/20 px-6 text-base font-semibold text-[#f6f3ed] hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-[#f2a65a] disabled:opacity-50"
              >
                Management sign-in
              </button>
            </form>
          </div>

          {/* Numeric Touch Keypad */}
          <div
            className="mx-auto grid w-full max-w-sm grid-cols-3 gap-2.5 sm:gap-3"
            data-testid="numeric-keypad"
          >
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={!hydrated || isSubmitting}
                onClick={() => handleDigit(digit)}
                className={keyBase}
                data-testid={`digit-${digit}`}
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              disabled={!hydrated || isSubmitting || pin.length === 0}
              onClick={handleClear}
              className={utilBase}
              data-testid="keypad-clear"
            >
              Clear
            </button>

            <button
              type="button"
              disabled={!hydrated || isSubmitting}
              onClick={() => handleDigit("0")}
              className={keyBase}
              data-testid="digit-0"
            >
              0
            </button>

            <button
              type="button"
              disabled={!hydrated || isSubmitting || pin.length === 0}
              onClick={handleBackspace}
              className={utilBase}
              data-testid="keypad-backspace"
            >
              Delete
            </button>
          </div>
        </div>
      </main>

      <footer className="relative z-10 px-4 pb-4 text-center text-xs text-[#aaa7a1]/80">
        <p>
          Use your individual 4-digit employee PIN to sign in. Sessions
          automatically clear after 45 seconds of inactivity.
        </p>
      </footer>
    </div>
  );
}
