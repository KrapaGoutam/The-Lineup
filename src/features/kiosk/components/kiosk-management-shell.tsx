"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <p className="text-sm text-[#aaa7a1]">
            Physical kiosk · {context.organizationName} / {context.locationName}
          </p>
          <h1 className="font-serif text-2xl font-semibold">
            Kiosk management
          </h1>
        </div>
        {state ? (
          <Button
            variant="outline"
            className="border-white/20 text-[#f6f3ed] hover:bg-white/10"
            onClick={() => void logout()}
            disabled={!hydrated || busy}
          >
            Sign out
          </Button>
        ) : (
          <Link
            href="/kiosk"
            prefetch={false}
            className="inline-flex min-h-11 items-center rounded-xl border border-white/20 px-4 text-sm font-semibold"
          >
            Employee kiosk
          </Link>
        )}
      </header>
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
          className="mx-auto flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-white/10 bg-[#141416] p-6"
        >
          <h2 className="text-xl font-semibold">Management sign-in</h2>
          <label htmlFor="management-pin" className="text-sm font-medium">
            Your 4-digit PIN
          </label>
          <Input
            id="management-pin"
            className="border-white/20 bg-[#0b0b0d] text-[#f6f3ed]"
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
            className="bg-[#f2a65a] text-[#1c1007] hover:bg-[#f2a65a]/90"
            disabled={!hydrated || busy || pin.length !== 4}
          >
            {busy ? "Verifying…" : "Sign in"}
          </Button>
        </form>
      ) : (
        <>
          <section className="rounded-2xl border border-white/10 bg-[#141416] p-5">
            <p className="text-sm text-[#aaa7a1]">
              Management workspace ·{" "}
              {state.authority === "owner" ? "Owner" : "Manager"}
            </p>
            <h2 className="mt-1 text-xl font-semibold">
              {state.organizationName} / {state.locationName}
            </h2>
            {state.authority === "owner" && (
              <div className="mt-4 flex max-w-md flex-col gap-2">
                <label
                  htmlFor="management-workspace"
                  className="text-sm font-medium"
                >
                  Switch workspace
                </label>
                <select
                  id="management-workspace"
                  className="min-h-11 rounded-xl border border-white/20 bg-[#141416] px-3 text-[#f6f3ed]"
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
                <p className="text-sm text-[#aaa7a1]">
                  Employee clock-ins stay at {state.homeLocationName}.
                </p>
              </div>
            )}
          </section>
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
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[#aaa7a1]">
            <span>
              Management sessions expire after 10 minutes of inactivity.
            </span>
            <Button
              variant="outline"
              className="border-white/20 text-[#f6f3ed] hover:bg-white/10"
              disabled={!hydrated || busy}
              onClick={() => void command({ command: "continue" })}
            >
              Stay signed in
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
