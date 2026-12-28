"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  ArrowLeft,
  CornerDownLeft,
  Delete,
  KeyRound,
  Sparkles,
  UserPlus,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  isValidPasscode,
  type AppRole,
  type Designation,
} from "@/features/auth/domain/passcode";
import {
  isValidContact,
  isValidDisplayName,
} from "@/features/auth/domain/registration";
import { settleSignOut } from "@/lib/client-sign-out";
import { fetchWithTimeout } from "@/lib/deadline";
import { completePinLogin } from "@/lib/pin-login-navigation";
import { demoAccounts as staticDemoAccounts } from "@/lib/demo-data";

export type SignedInUser = {
  profileId: string;
  name: string;
  role: AppRole;
  // Feature 014: the finer 4-value label `role` is derived from
  // (`designationToRole`). Every capability check still reads `role`;
  // `designation` exists so the Team tab can gate who may change whose
  // label without a fourth permission tier.
  designation: Designation;
  // Feature 015: scopes every real-mode query (schedule, allocation,
  // tips, roster). Demo mode never queries anything with it, but every
  // SignedInUser still carries a value -- a stable placeholder
  // ("demo-org") for demo accounts -- so the type stays one shape
  // instead of an optional field threaded through every consumer.
  organizationId: string;
};

export type RegisterDemoResult =
  | { ok: true; account: SignedInUser }
  | { ok: false; error: string };

const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * Feature 013: additive alongside the typed input, never a replacement —
 * both write to the same `passcode` state via the same capped-at-4 rule,
 * so there's no divergence between typing and tapping.
 *
 * Bug fix: visibility is no longer a bare `lg:hidden` width breakpoint —
 * a large landscape tablet (a real touch device, no physical keyboard)
 * can easily exceed that width and would otherwise lose its only input
 * method. The compound media query below hides the keypad only when
 * BOTH conditions hold (desktop-width AND a fine pointer, i.e. an actual
 * mouse/trackpad) -- a coarse-pointer (touch) device keeps the keypad
 * at any width. `disabled` mirrors the submit button's own `pending`
 * guard, so a request in flight can't be double-triggered by a second
 * tap. The Enter button is a real `type="submit"` -- it participates in
 * the surrounding `<form>`'s native submit, the same as a physical
 * Enter key would, rather than a separate handler that could drift out
 * of sync with it.
 */
function NumericKeypad({
  onDigit,
  onBackspace,
  disabled,
}: {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  disabled: boolean;
}) {
  return (
    <div
      className="mt-3 grid grid-cols-3 gap-2 [@media(min-width:64rem)_and_(pointer:fine)]:hidden"
      aria-label="Numeric keypad"
    >
      {KEYPAD_DIGITS.map((digit) => (
        <Button
          key={digit}
          type="button"
          variant="secondary"
          className="h-14 font-mono text-lg font-semibold"
          aria-label={`Digit ${digit}`}
          onClick={() => onDigit(digit)}
          disabled={disabled}
        >
          {digit}
        </Button>
      ))}
      <Button
        type="submit"
        variant="secondary"
        className="h-14"
        aria-label="Enter"
        disabled={disabled}
      >
        <CornerDownLeft aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="h-14 font-mono text-lg font-semibold"
        aria-label="Digit 0"
        onClick={() => onDigit("0")}
        disabled={disabled}
      >
        0
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="h-14"
        aria-label="Backspace"
        onClick={onBackspace}
        disabled={disabled}
      >
        <Delete aria-hidden="true" />
      </Button>
    </div>
  );
}

export function LoginScreen({
  demoMode,
  restaurantSlug,
  onSignIn,
  demoAccounts = staticDemoAccounts,
  onRegisterDemo,
}: {
  demoMode: boolean;
  restaurantSlug: string;
  onSignIn: (user: SignedInUser) => void;
  /** Demo mode only: the current session's passcode -> account lookup, extended live by registration. */
  demoAccounts?: Record<string, SignedInUser>;
  /** Demo mode only: registers a new in-memory team member for this session. */
  onRegisterDemo?: (input: {
    displayName: string;
    passcode: string;
  }) => RegisterDemoResult;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const universal = !demoMode && restaurantSlug === "";
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setHydrated(true), []);

  /**
   * Bug fix: factored out of the form's `onSubmit` so both a real
   * submit (physical Enter, the virtual keypad's Enter button -- it's
   * a real `type="submit"`, so it already goes through this same
   * `<form onSubmit>` path, no separate handler needed) and the
   * auto-submit effect below call the exact same logic -- no risk of
   * the two ever drifting apart.
   *
   * On any failure (invalid length, unrecognized passcode, a lockout,
   * or a network error), the passcode is cleared: never leave a wrong
   * 4-digit guess sitting in the field where it'd either get silently
   * resubmitted or make it easy to keep guessing without noticing nothing
   * changed. `pending` doubles as the re-entrancy guard the virtual
   * keypad's own `disabled` prop already reflects, so a second tap or a
   * stray auto-submit re-trigger while a request is in flight is a no-op.
   */
  async function attemptSignIn(candidatePasscode: string) {
    if (pending) return;
    setError("");
    if (!isValidPasscode(candidatePasscode)) {
      setError("Enter your 4-digit restaurant passcode.");
      return;
    }
    if (demoMode) {
      const account = demoAccounts[candidatePasscode];
      if (!account) {
        setError("Passcode not recognized. Check it or register.");
        setPasscode("");
        return;
      }
      onSignIn(account);
      return;
    }
    setPending(true);
    try {
      // V2-003.004: never let a delayed sign-out land after this sign-in.
      await settleSignOut();
      const response = await fetchWithTimeout("/api/auth/passcode", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(universal ? {} : { restaurantSlug }),
          passcode: candidatePasscode,
        }),
      });
      const payload = (await response.json()) as {
        user?: SignedInUser;
        error?: string;
        code?: string;
        next?: string;
      };
      if (response.ok && payload.next) {
        completePinLogin(payload.next);
        return;
      }
      if (!response.ok || !payload.user) {
        setError(
          payload.code === "org_lockout"
            ? "Too many failed attempts across this restaurant right now. Ask a manager who's already signed in to clear the lockout, or try again shortly."
            : (payload.error ?? "Unable to sign in."),
        );
        setPasscode("");
        return;
      }
      onSignIn(payload.user);
    } catch {
      setError("The restaurant service is unavailable. Please try again.");
      setPasscode("");
    } finally {
      setPending(false);
    }
  }

  function submitPasscode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void attemptSignIn(passcode);
  }

  // Bug fix: auto-submit the instant a 4th digit is entered, whether
  // typed or tapped -- `attemptSignIn`'s own `isValidPasscode` guard
  // (and the `pending` re-entrancy check) makes this safe to fire from
  // an effect rather than only from an explicit submit. Triggering that
  // state update the instant the 4th digit lands (not synchronizing
  // from some external system) is the whole point here, hence the
  // inline lint exception below rather than restructuring around it.
  useEffect(() => {
    if (mode === "login" && passcode.length === 4) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void attemptSignIn(passcode);
    }
    // attemptSignIn intentionally omitted -- it closes over `pending`/
    // `passcode` fresh each render already; re-running this effect for
    // every one of its own dependency changes (rather than only when
    // `passcode` reaches 4 digits) would defeat the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passcode, mode]);

  async function submitRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const displayName = String(form.get("displayName") ?? "").trim();
    const contact = String(form.get("contact") ?? "").trim();
    const chosenPasscode = String(form.get("passcode") ?? "").replace(
      /\D/g,
      "",
    );

    if (!isValidDisplayName(displayName)) {
      setError("Enter the name your manager knows you by.");
      return;
    }
    if (!isValidContact(contact)) {
      setError("Leave this blank or enter a valid phone number or email.");
      return;
    }
    if (!isValidPasscode(chosenPasscode)) {
      setError("Choose a 4-digit passcode.");
      return;
    }

    if (demoMode) {
      const result = onRegisterDemo?.({
        displayName,
        passcode: chosenPasscode,
      });
      if (!result || !result.ok) {
        setError(result?.error ?? "Unable to register right now.");
        return;
      }
      onSignIn(result.account);
      return;
    }

    setPending(true);
    try {
      await settleSignOut();
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          restaurantSlug,
          displayName,
          contact,
          passcode: chosenPasscode,
        }),
      });
      const payload = (await response.json()) as {
        user?: SignedInUser;
        error?: string;
        next?: string;
      };
      if (response.ok && payload.next) {
        completePinLogin(payload.next);
        return;
      }
      if (!response.ok || !payload.user) {
        setError(payload.error ?? "Unable to register right now.");
        return;
      }
      onSignIn(payload.user);
    } catch {
      setError("The restaurant service is unavailable. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_-20%,rgba(242,166,90,0.22),transparent_40%)]" />
      <ThemeToggle className="absolute top-4 right-4" />
      <div className="relative w-full max-w-md">
        <div className="mb-7 text-center">
          {!universal && (
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://www.monkswebster.com/assets/img/logo-light.png"
                alt="The Monk's Logo"
                className="h-10 object-contain"
              />
            </div>
          )}
          <p className="text-primary mt-5 text-xs font-bold tracking-[0.2em] uppercase">
            {universal ? "The Lineup" : "Restaurant sign-in"}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em]">
            {mode === "login"
              ? universal
                ? "Enter your 4-digit PIN"
                : "Your shift starts here"
              : "Create your account"}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm leading-6">
            {mode === "login"
              ? universal
                ? "One personal PIN for every restaurant where you work."
                : "Use your existing restaurant PIN to enable universal sign-in. If it is already claimed, you will be asked to choose a different PIN."
              : "Choose a 4-digit passcode. You'll be signed in immediately as a server — a manager can promote you later."}
          </p>
        </div>

        <Card className="bg-card/90 overflow-hidden backdrop-blur-xl">
          <CardContent className="p-6 sm:p-7">
            {mode === "login" ? (
              <form onSubmit={submitPasscode} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="passcode">
                    {universal ? "Personal PIN" : "Restaurant passcode"}
                  </Label>
                  <div className="relative">
                    <KeyRound
                      className="text-muted-foreground absolute top-1/2 left-3 size-5 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <Input
                      id="passcode"
                      aria-describedby="passcode-help"
                      autoComplete="current-password"
                      // Bug fix: masked -- a PIN must never render as
                      // plain digits on screen. `type="password"` still
                      // pairs correctly with `inputMode="numeric"` for a
                      // numeric virtual keyboard on mobile.
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={4}
                      value={passcode}
                      onChange={(event) =>
                        setPasscode(
                          event.target.value.replace(/\D/g, "").slice(0, 4),
                        )
                      }
                      placeholder="••••"
                      className="h-14 pl-11 text-center font-mono text-xl tracking-[0.35em]"
                      autoFocus
                      disabled={pending}
                    />
                  </div>
                  <p
                    id="passcode-help"
                    className="text-muted-foreground text-xs"
                  >
                    {universal
                      ? "No username or restaurant selection required. Existing users: use your restaurant link once to enable universal sign-in."
                      : "Your restaurant link is used only to verify your existing identity. Location access is checked after sign-in."}
                  </p>
                  <NumericKeypad
                    onDigit={(digit) =>
                      setPasscode((current) => (current + digit).slice(0, 4))
                    }
                    onBackspace={() =>
                      setPasscode((current) => current.slice(0, -1))
                    }
                    disabled={pending}
                  />
                </div>
                {error ? (
                  <p className="text-destructive text-sm" aria-live="polite">
                    {error}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={pending || !hydrated}
                >
                  {pending ? "Opening workspace…" : "Open workspace"}
                </Button>
                {(!universal || demoMode) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setError("");
                    }}
                    className="text-muted-foreground hover:text-foreground min-h-11 w-full text-sm font-medium"
                  >
                    Not registered? Create an account
                  </button>
                )}
              </form>
            ) : (
              <form onSubmit={submitRegister} className="space-y-5">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError("");
                  }}
                  className="text-muted-foreground hover:text-foreground flex min-h-11 items-center gap-2 text-sm"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" /> Back to
                  passcode
                </button>
                <div className="space-y-2">
                  <Label htmlFor="displayName">Your name</Label>
                  <Input
                    id="displayName"
                    name="displayName"
                    placeholder="Name your manager recognizes"
                    autoComplete="name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contact">
                    Phone or email{" "}
                    <span className="text-muted-foreground font-normal">
                      (optional)
                    </span>
                  </Label>
                  <Input
                    id="contact"
                    name="contact"
                    placeholder="So your manager can reach you"
                    autoComplete="email"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="register-passcode">Choose a passcode</Label>
                  <Input
                    id="register-passcode"
                    name="passcode"
                    // Bug fix: masked, matching the login passcode field.
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    autoComplete="new-password"
                    placeholder="••••"
                    className="font-mono tracking-[0.35em]"
                    required
                  />
                  <p className="text-muted-foreground text-xs">
                    4 digits. Must be different from every other passcode at
                    this restaurant.
                  </p>
                </div>
                {error ? (
                  <p className="text-destructive text-sm" aria-live="polite">
                    {error}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={pending || !hydrated}
                >
                  <UserPlus className="size-4" aria-hidden="true" />{" "}
                  {pending ? "Creating account…" : "Create account"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        {demoMode ? (
          <div className="border-border bg-background/60 text-muted-foreground mt-4 rounded-2xl border p-4 text-xs leading-5">
            <p className="text-foreground flex items-center gap-2 font-semibold">
              <Sparkles className="text-primary size-4" aria-hidden="true" />{" "}
              Interactive demo
            </p>
            <p className="mt-1">
              Manager: <span className="text-foreground font-mono">2468</span> ·
              Server: <span className="text-foreground font-mono">1357</span> ·
              Owner: <span className="text-foreground font-mono">9999</span>
            </p>
          </div>
        ) : null}
      </div>
    </main>
  );
}
