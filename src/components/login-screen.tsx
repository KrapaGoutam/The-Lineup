"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Lock,
  Sparkles,
  UserPlus,
  WifiOff,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericKeypad } from "@/components/ui/numeric-keypad";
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
import { cn } from "@/lib/utils";

/** Which kind of failure the sign-in screen is showing (drives the icon and tone). */
type SignInNotice = "invalid" | "lockout" | "network" | "info";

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
  const [error, setErrorText] = useState("");
  const [notice, setNotice] = useState<SignInNotice>("invalid");
  const [pending, setPending] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setHydrated(true), []);

  function setError(message: string, kind: SignInNotice = "invalid") {
    setErrorText(message);
    setNotice(kind);
  }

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
      setError("Enter your 4-digit restaurant passcode.", "info");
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
          payload.code === "org_lockout" || response.status === 429
            ? "lockout"
            : "invalid",
        );
        setPasscode("");
        return;
      }
      onSignIn(payload.user);
    } catch {
      setError(
        "The restaurant service is unavailable. Please try again.",
        "network",
      );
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
      setError(
        "The restaurant service is unavailable. Please try again.",
        "network",
      );
    } finally {
      setPending(false);
    }
  }

  const complete = passcode.length === 4;
  // Monk's branding only where the slug maps to it; any other restaurant gets
  // its initial, and the universal screen the neutral TheLineup mark.
  const isMonks = /monk/i.test(restaurantSlug);
  const brandName = restaurantSlug
    .split("-")
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
  const heading =
    mode === "login"
      ? universal
        ? "Enter your 4-digit PIN"
        : "Your shift starts here"
      : "Create your account";

  return (
    <main className="bg-background grid min-h-screen grid-cols-1 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]">
      {/* Approved Option B artwork: decorative, local asset, a CSS background
          on an element that only exists at desktop width, so phones and
          tablets never download it. */}
      <aside
        aria-hidden="true"
        data-testid="signin-art"
        className="relative hidden bg-[#161009] bg-[url('/brand/signin-hospitality.svg')] bg-[length:auto_100%] bg-center bg-no-repeat lg:block"
      />
      <div className="relative flex min-h-screen flex-col items-center justify-center px-5 py-6">
        <ThemeToggle className="absolute top-4 right-4" />
        <div className="w-full max-w-[26rem]">
          <div className="mb-4 flex flex-col items-center text-center">
            {universal || !isMonks ? (
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="bg-foreground text-background grid size-8 place-items-center rounded-lg text-sm font-semibold"
                >
                  {universal ? "L" : (brandName[0] ?? "L")}
                </span>
                <span className="text-lg font-semibold tracking-[-0.02em]">
                  {universal ? "TheLineup" : brandName}
                </span>
              </div>
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/the-monks-logo.svg"
                  alt="The Monk's Logo"
                  className="h-9 object-contain"
                />
              </div>
            )}
            <h1 className="mt-6 text-[1.75rem] font-semibold tracking-[-0.04em]">
              {heading}
            </h1>
            <p className="text-muted-foreground mt-2 max-w-sm text-sm leading-6">
              {mode === "login"
                ? universal
                  ? "One personal PIN for every restaurant where you work."
                  : "Use your existing restaurant PIN to enable universal sign-in. If it is already claimed, you will be asked to choose a different PIN."
                : "Choose a 4-digit passcode. You'll be signed in immediately as a server — a manager can promote you later."}
            </p>
          </div>

          {mode === "login" ? (
            <form onSubmit={submitPasscode} className="space-y-4">
              <div className="space-y-2">
                <Label
                  htmlFor="passcode"
                  className="text-muted-foreground block text-center text-[11px] font-semibold tracking-[0.18em] uppercase"
                >
                  {universal ? "Personal PIN" : "Restaurant passcode"}
                </Label>
                {/* The real (masked) input stays in the DOM for typing, label,
                    autofill and screen readers; the slots below only mirror it. */}
                <div className="sr-only">
                  <Input
                    id="passcode"
                    aria-describedby="passcode-help"
                    autoComplete="current-password"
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
                    autoFocus
                    disabled={pending}
                  />
                </div>
                <div
                  aria-hidden="true"
                  data-testid="pin-slots"
                  className="flex justify-center gap-4 py-2"
                >
                  {[0, 1, 2, 3].map((slot) => (
                    <span
                      key={slot}
                      className={cn(
                        "flex h-10 w-11 items-center justify-center border-b-2 text-3xl leading-none transition-colors",
                        slot < passcode.length
                          ? "border-primary text-foreground"
                          : slot === passcode.length && !pending
                            ? "border-foreground/70 text-transparent"
                            : "border-border text-transparent",
                      )}
                    >
                      {slot < passcode.length ? "•" : "\u00a0"}
                    </span>
                  ))}
                </div>
                <p
                  id="passcode-help"
                  className="text-muted-foreground text-center text-xs"
                >
                  Use the keypad or your keyboard.
                </p>
              </div>
              <NumericKeypad
                leftKey="clear"
                hideOnFinePointer={false}
                className="mt-0 gap-2.5 [&_button]:h-12 [&_button]:rounded-full"
                onDigit={(digit) =>
                  setPasscode((current) => (current + digit).slice(0, 4))
                }
                onBackspace={() =>
                  setPasscode((current) => current.slice(0, -1))
                }
                onClear={() => {
                  setPasscode("");
                  setError("");
                }}
                disabled={pending}
              />
              {error ? (
                <div
                  role="alert"
                  data-notice={notice}
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-5",
                    notice === "info"
                      ? "border-border bg-inset text-foreground"
                      : "border-destructive/40 bg-destructive/10 text-destructive",
                  )}
                >
                  {notice === "lockout" ? (
                    <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                  ) : notice === "network" ? (
                    <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
                  ) : (
                    <AlertTriangle
                      className="mt-0.5 size-4 shrink-0"
                      aria-hidden
                    />
                  )}
                  <span>{error}</span>
                </div>
              ) : null}
              <Button
                type="submit"
                variant={complete ? "default" : "secondary"}
                className="h-12 w-full rounded-full"
                disabled={pending || !hydrated}
              >
                {pending ? "Opening workspace…" : "Open workspace"}
              </Button>
              <p className="text-muted-foreground text-center text-xs leading-5">
                {universal
                  ? "No username or restaurant selection required. Existing users: use your restaurant link once to enable universal sign-in."
                  : "Your restaurant link is used only to verify your existing identity. Location access is checked after sign-in."}
              </p>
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
                  4 digits. Must be different from every other passcode at this
                  restaurant.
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

          {demoMode ? (
            <div className="border-border bg-background/60 text-muted-foreground mt-4 rounded-2xl border p-4 text-xs leading-5">
              <p className="text-foreground flex items-center gap-2 font-semibold">
                <Sparkles className="text-primary size-4" aria-hidden="true" />{" "}
                Interactive demo
              </p>
              <p className="mt-1">
                Manager: <span className="text-foreground font-mono">2468</span>{" "}
                · Server:{" "}
                <span className="text-foreground font-mono">1357</span> · Owner:{" "}
                <span className="text-foreground font-mono">9999</span>
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
