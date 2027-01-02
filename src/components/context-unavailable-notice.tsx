"use client";

import { ChevronRight, RefreshCw, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useTransition,
  useSyncExternalStore,
} from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { OrganizationMark } from "@/components/organization-mark";
import { clearActiveContextAction } from "@/features/context/actions/context-actions";
import { requestSignOut } from "@/lib/client-sign-out";
import { useContextSwitch } from "@/features/context/components/use-context-switch";
import type { AvailableContextSummary } from "@/features/context/domain/active-context";
import { groupContextsByOrganization } from "@/features/context/domain/context-navigation";
import { ContextSettings } from "@/features/settings/components/context-settings";
import { SystemAdministrationEntry } from "@/features/organizations/components/system-administration-entry";

const subscribeHydration = () => () => {};

/** How long a location switch may stay "opening" before recovery actions appear. */
export const SWITCH_STALL_MS = 12_000;

/**
 * V2-003.001/.002: shown when the server could not establish ONE verified
 * (organization, location) for an authenticated request. No operational data
 * has been loaded. The user can explicitly choose among their VERIFIED
 * eligible locations (the choice is only a request; the server re-validates
 * it) or retry. It never invents an eligible context and never lists anything
 * beyond what the server returned for this user.
 */
export function ContextUnavailableNotice({
  status,
  availableContexts = [],
  availableContextsFailed = false,
  restaurantSlug,
}: {
  status: "selection_required" | "invalid_context" | "error" | "no_access";
  availableContexts?: readonly AvailableContextSummary[];
  availableContextsFailed?: boolean;
  restaurantSlug?: string;
}) {
  // SSR choices must not accept clicks before their event handlers hydrate.
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
  const [showSettings, setShowSettings] = useState(false);
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const { switchingTo, switchTo, switchError, sessionExpired } =
    useContextSwitch();
  const [clearing, startClear] = useTransition();
  const [clearFailed, setClearFailed] = useState(false);

  const [signingOut, startSignOut] = useTransition();
  // V2.0.16 Phase 4F: bounded recovery. A switch that never finishes (for
  // example after the session expired) must not leave the picker looking
  // frozen: after SWITCH_STALL_MS the user can retry or sign in again.
  // This is a recovery path, not a claim about the original root cause.
  const [stalled, setStalled] = useState(false);
  const switchingKey = switchingTo?.locationId ?? null;
  useEffect(() => {
    if (!switchingKey) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStalled(false);
      return;
    }
    const timer = setTimeout(() => setStalled(true), SWITCH_STALL_MS);
    return () => clearTimeout(timer);
  }, [switchingKey]);
  const copy =
    status === "no_access"
      ? {
          title: "No restaurant location assigned",
          body: "Your sign-in was successful, but your account doesn't currently have access to a restaurant location. Ask your manager to assign you to a location. No restaurant data has been loaded.",
        }
      : status === "selection_required"
        ? {
            title: "Choose a location",
            body: "Your account can work at more than one location. Choose where to work before this workspace opens.",
          }
        : status === "invalid_context"
          ? {
              title: "Location selection is no longer valid",
              body: "That location doesn't match your current access. No data has been loaded. Choose a location you can access, or try again.",
            }
          : {
              title: "Workspace unavailable",
              body: "We couldn't verify your location access right now. No data has been loaded. Please try again.",
            };

  const showChoices = status !== "error" && availableContexts.length > 0;
  const groups = groupContextsByOrganization(availableContexts);

  return (
    <main
      className="mx-auto flex min-h-dvh max-w-xl items-center justify-center p-4"
      data-testid="context-unavailable"
      data-context-status={status}
    >
      {showSettings && restaurantSlug ? (
        <ContextSettings
          key={restaurantSlug}
          restaurantSlug={restaurantSlug}
          onBack={() => setShowSettings(false)}
        />
      ) : (
        <Card className="rounded-dialog w-full">
          <CardContent className="flex flex-col gap-3 p-6 sm:p-8">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="bg-foreground text-background grid size-7 place-items-center rounded-md text-xs font-semibold"
              >
                L
              </span>
              <span className="text-sm font-semibold">TheLineup</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <ShieldAlert
                aria-hidden
                className="text-muted-foreground size-5"
              />
              <h1 className="text-xl font-semibold tracking-[-0.02em]">
                {copy.title}
              </h1>
            </div>
            <p className="text-muted-foreground text-sm">{copy.body}</p>
            <SystemAdministrationEntry compact />
            {restaurantSlug ? (
              <Button variant="secondary" onClick={() => setShowSettings(true)}>
                Settings
              </Button>
            ) : null}

            {showChoices ? (
              <nav
                aria-label="Available locations"
                className="flex flex-col gap-3"
              >
                {groups.map((group) => (
                  <section
                    key={group.organizationId}
                    aria-label={group.organizationName}
                    className="border-border rounded-panel border p-3"
                  >
                    <div className="flex items-center gap-3 pb-2">
                      <OrganizationMark
                        name={group.organizationName}
                        slug={group.locations[0]?.organizationSlug}
                      />
                      <h2 className="text-sm font-semibold">
                        {group.organizationName}
                      </h2>
                    </div>
                    <ul className="flex flex-col gap-1.5">
                      {group.locations.map((context) => (
                        <li key={context.locationId}>
                          <Button
                            variant="outline"
                            className="min-h-12 w-full justify-start"
                            disabled={!hydrated || !!switchingTo}
                            onClick={() => switchTo(context)}
                            data-location-id={context.locationId}
                          >
                            <span className="flex-1 text-left">
                              {context.locationName}
                            </span>
                            <ChevronRight
                              aria-hidden
                              className="text-muted-foreground size-4"
                            />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </nav>
            ) : null}

            {status !== "error" && availableContextsFailed ? (
              <p role="alert" className="text-destructive text-sm">
                We couldn&apos;t load your locations. Please try again.
              </p>
            ) : null}

            {switchError ? (
              <p role="alert" className="text-destructive text-sm">
                {switchError}
              </p>
            ) : null}

            {clearFailed ? (
              <p role="alert" className="text-destructive text-sm">
                We couldn&apos;t clear the saved location. Please try again.
              </p>
            ) : null}

            {switchingTo ? (
              <p role="status" className="text-muted-foreground text-sm">
                Opening {switchingTo.organizationName} —{" "}
                {switchingTo.locationName}…
              </p>
            ) : null}

            {stalled || (switchError && !switchingTo) ? (
              <div
                data-testid="picker-recovery"
                className="border-border bg-inset flex flex-col gap-2 rounded-xl border p-3"
              >
                <p className="text-sm">
                  {sessionExpired
                    ? "Choosing a location needs a signed-in session."
                    : stalled
                      ? "This is taking longer than expected. Your previous location is unchanged."
                      : "If this keeps happening your session may have expired."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={sessionExpired ? "outline" : "secondary"}
                    className="min-h-11"
                    disabled={retrying}
                    onClick={() => startRetry(() => router.refresh())}
                  >
                    <RefreshCw aria-hidden className="size-4" />
                    {retrying ? "Checking…" : "Reload locations"}
                  </Button>
                  <Button
                    variant={sessionExpired ? "default" : "outline"}
                    className="min-h-11"
                    disabled={signingOut}
                    onClick={() =>
                      startSignOut(async () => {
                        await requestSignOut();
                        window.location.replace("/");
                      })
                    }
                    data-testid="picker-sign-in-again"
                  >
                    {signingOut ? "Signing out…" : "Sign in again"}
                  </Button>
                </div>
              </div>
            ) : null}

            {status === "no_access" ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  className="min-h-11"
                  disabled={retrying || signingOut}
                  onClick={() => startRetry(() => router.refresh())}
                  data-testid="no-access-retry"
                >
                  <RefreshCw aria-hidden className="size-4" />
                  {retrying ? "Checking…" : "Check again"}
                </Button>
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={signingOut}
                  onClick={() =>
                    startSignOut(async () => {
                      await requestSignOut();
                      router.refresh();
                    })
                  }
                  data-testid="no-access-sign-out"
                >
                  {signingOut ? "Signing out…" : "Sign out"}
                </Button>
              </div>
            ) : null}

            {status === "error" ||
            status === "invalid_context" ||
            availableContextsFailed ? (
              <Button
                variant="secondary"
                className="min-h-11 self-start"
                disabled={retrying}
                onClick={() => startRetry(() => router.refresh())}
              >
                <RefreshCw aria-hidden className="size-4" />
                {retrying ? "Checking…" : "Try again"}
              </Button>
            ) : null}

            {status === "invalid_context" ? (
              <Button
                variant="outline"
                className="min-h-11 self-start"
                disabled={clearing || !!switchingTo}
                onClick={() =>
                  startClear(async () => {
                    setClearFailed(false);
                    try {
                      const result = await clearActiveContextAction();
                      if (!result.ok) {
                        setClearFailed(true);
                        return;
                      }
                    } catch {
                      setClearFailed(true);
                      return;
                    }
                    router.refresh();
                  })
                }
                data-testid="context-clear-saved"
              >
                {clearing ? "Clearing…" : "Clear saved location"}
              </Button>
            ) : null}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
