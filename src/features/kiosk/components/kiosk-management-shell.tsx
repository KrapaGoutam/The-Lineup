"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import { ManagementWorkspace } from "./management/management-workspace";
import type { KioskActiveContext } from "../domain/kiosk-device";
import type {
  KioskManagementState,
  ManagementCommand,
} from "../data/kiosk-management-session";
import {
  kioskManagementCommandAction,
  kioskManagementLogoutAction,
  kioskManagementSignInAction,
} from "../actions/kiosk-management-actions";

const subscribeHydration = () => () => {};

export function KioskManagementShell({
  context,
  initialState,
}: {
  context: KioskActiveContext;
  initialState: KioskManagementState | null;
}) {
  const hydrated = React.useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
  const [state, setState] = React.useState(initialState);
  const [pin, setPin] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const pending = React.useRef(false);
  const polling = React.useRef(false);
  const mutationVersion = React.useRef(0);

  const command = React.useCallback(async (input: ManagementCommand) => {
    const interactive = input.command !== "status";
    if (pending.current || (!interactive && polling.current)) return;
    const version = interactive
      ? ++mutationVersion.current
      : mutationVersion.current;
    if (interactive) {
      pending.current = true;
      setBusy(true);
      setError("");
    } else {
      polling.current = true;
    }
    try {
      const result = await kioskManagementCommandAction(input);
      // A background read must not overwrite a later switch/toggle/sign-out.
      if (!interactive && version !== mutationVersion.current) return;
      if (result.ok) setState(result.data);
      else {
        setError(result.error);
        if (result.code === "session_expired" || !interactive) setState(null);
      }
    } catch {
      if (!interactive && version !== mutationVersion.current) return;
      setState(null);
      setError("Management service unavailable. Sign in again.");
    } finally {
      if (interactive) {
        pending.current = false;
        setBusy(false);
      } else {
        polling.current = false;
      }
    }
  }, []);

  const expiresAt = state?.expiresAt;
  React.useEffect(() => {
    if (!expiresAt) return;
    const timeout = window.setTimeout(
      () => {
        setState(null);
        setError("Management session expired. Sign in again.");
      },
      Math.max(0, Date.parse(expiresAt) - Date.now()),
    );
    const poll = window.setInterval(
      () => void command({ command: "status" }),
      15000,
    );
    const refresh = () => {
      if (document.visibilityState === "visible")
        void command({ command: "status" });
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", restore);
    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", restore);
    };
  }, [expiresAt, command]);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    mutationVersion.current += 1;
    setBusy(true);
    setError("");
    try {
      const result = await kioskManagementSignInAction({ pin });
      if (result.ok) setState(result.data);
      else setError(result.error);
    } catch {
      setError("Management sign-in failed. Try again.");
    } finally {
      setPin("");
      setBusy(false);
      pending.current = false;
    }
  }

  async function logout() {
    if (pending.current) return;
    pending.current = true;
    mutationVersion.current += 1;
    setBusy(true);
    setError("");
    try {
      const result = await kioskManagementLogoutAction();
      if (result.ok) {
        setState(null);
        window.location.replace("/kiosk");
      } else setError(result.error);
    } catch {
      setError("Sign-out failed. Try again.");
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }

  const { resolved: themeResolved, toggle: toggleTheme } = useTheme();

  return (
    <main className="km-themed flex min-h-dvh w-full flex-col bg-[#0f0e0c] text-[#f6f3ed]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl font-semibold">
            Kiosk management
          </h1>
          <p className="text-sm text-[#aaa7a1]">
            Physical kiosk · {context.organizationName} / {context.locationName}
          </p>
          {state && (
            <div className="flex flex-wrap items-center gap-x-2 text-sm text-[#aaa7a1]">
              <p>
                Management workspace ·{" "}
                {state.authority === "owner" ? "Owner" : "Manager"}
              </p>
              <span aria-hidden="true">·</span>
              <h2 className="font-semibold text-[#f6f3ed]">
                {state.organizationName} / {state.locationName}
              </h2>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {state && state.authority === "owner" && (
            <div className="flex flex-col gap-1">
              <label
                htmlFor="management-workspace"
                className="text-xs font-semibold text-[#aaa7a1]"
              >
                Switch workspace
              </label>
              <select
                id="management-workspace"
                className="min-h-12 rounded-xl border border-white/20 bg-[#141416] px-3 text-[#f6f3ed]"
                value={state.locationId}
                disabled={!hydrated || busy}
                onChange={(event) =>
                  void command({
                    command: "switch",
                    locationId: event.target.value,
                  })
                }
              >
                {state.workspaces.map((workspace) => (
                  <option key={workspace.id} value={workspace.id}>
                    {workspace.organizationName} / {workspace.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {state && state.authority === "owner" && (
            <p className="max-w-[12rem] pb-2 text-xs text-[#aaa7a1]">
              Employee clock-ins stay at {state.homeLocationName}.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-12 border-white/20 text-[#f6f3ed] hover:bg-white/10"
            onClick={toggleTheme}
            aria-label={
              themeResolved === "light"
                ? "Switch to dark theme"
                : "Switch to light theme"
            }
          >
            {themeResolved === "light" ? "Dark" : "Light"}
          </Button>
          {state ? (
            <Button
              variant="outline"
              className="min-h-12 border-white/20 px-5 text-[#f6f3ed] hover:bg-white/10"
              onClick={() => void logout()}
              disabled={!hydrated || busy}
            >
              Sign out
            </Button>
          ) : (
            <Link
              href="/kiosk"
              prefetch={false}
              className="inline-flex min-h-12 items-center rounded-xl border border-white/20 px-4 text-sm font-semibold"
            >
              Employee kiosk
            </Link>
          )}
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1500px] flex-1 flex-col gap-4 px-4 py-4 sm:px-6">
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-red-300"
          >
            {error}
          </p>
        )}
        {!state ? (
          <form
            onSubmit={signIn}
            className="mx-auto my-auto flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-white/10 bg-[#141416] p-6"
          >
            <h2 className="text-xl font-semibold">Management sign-in</h2>
            <label htmlFor="management-pin" className="text-sm font-medium">
              Your 4-digit PIN
            </label>
            <Input
              id="management-pin"
              className="h-14 border-white/20 bg-[#0b0b0d] text-2xl tracking-[0.5em] text-[#f6f3ed]"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              pattern="[0-9]{4}"
              required
              value={pin}
              onChange={(event) =>
                setPin(event.target.value.replace(/\D/g, "").slice(0, 4))
              }
              disabled={!hydrated || busy}
            />
            <Button
              type="submit"
              className="min-h-12 bg-[#f2a65a] text-[#1c1007] hover:bg-[#f2a65a]/90"
              disabled={!hydrated || busy || pin.length !== 4}
            >
              {busy ? "Verifying…" : "Sign in"}
            </Button>
          </form>
        ) : (
          <ManagementWorkspace
            key={state.locationId}
            state={state}
            hydrated={hydrated}
            onExpired={() => {
              setState(null);
              setError("Management session expired. Sign in again.");
            }}
            settings={
              <>
                {state.authority === "owner" && (
                  <section
                    aria-labelledby="management-settings"
                    className="rounded-2xl border border-white/10 bg-[#141416] p-5"
                  >
                    <h2
                      id="management-settings"
                      className="text-xl font-semibold"
                    >
                      Settings
                    </h2>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="font-medium">Manager access</p>
                        <p className="text-sm text-[#aaa7a1]">
                          Allow eligible managers to use management on this
                          branch.
                        </p>
                      </div>
                      <Button
                        role="switch"
                        aria-label="Manager access"
                        aria-checked={state.allowManagers}
                        variant={state.allowManagers ? "default" : "outline"}
                        className={
                          state.allowManagers
                            ? "bg-[#f2a65a] text-[#1c1007] hover:bg-[#f2a65a]/90"
                            : "border-white/20 text-[#f6f3ed] hover:bg-white/10"
                        }
                        disabled={!hydrated || busy}
                        onClick={() =>
                          void command({
                            command: "toggle",
                            locationId: state.locationId,
                            allowManagers: !state.allowManagers,
                          })
                        }
                      >
                        {state.allowManagers ? "Enabled" : "Disabled"}
                      </Button>
                    </div>
                  </section>
                )}
              </>
            }
          />
        )}
      </div>

      {state && (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3 text-sm text-[#aaa7a1] sm:px-6">
          <span>
            Management sessions expire after 10 minutes of inactivity.
          </span>
          <Button
            variant="outline"
            className="min-h-12 border-white/20 text-[#f6f3ed] hover:bg-white/10"
            disabled={!hydrated || busy}
            onClick={() => void command({ command: "continue" })}
          >
            Stay signed in
          </Button>
        </footer>
      )}
    </main>
  );
}
