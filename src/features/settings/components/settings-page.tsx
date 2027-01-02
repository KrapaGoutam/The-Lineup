"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  KeyRound,
  LogOut,
  MapPin,
  Printer,
  Tablet,
  Users,
  type LucideIcon,
} from "lucide-react";

import { AppearanceSwitch } from "@/components/appearance-switch";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { LocationAdministration } from "@/features/locations/components/location-administration";
import { ReportingCenterEntry } from "@/features/reporting/components/reporting-center-entry";
import { SystemAdministrationEntry } from "@/features/organizations/components/system-administration-entry";
import { PrintManagementPage } from "@/features/print-management/components/print-management-page";
import { KioskManagementPage } from "@/features/kiosk/components/kiosk-management-page";
import { useManageableKioskLocations } from "@/features/kiosk/components/use-manageable-kiosk-locations";
import type { ShiftDefaults } from "@/features/schedules/domain/shift-planning";
import type { DayHours } from "@/hooks/use-restaurant-clock";
import type { AppTab } from "@/lib/app-tab";
import type { SignedInUser } from "@/components/login-screen";
import type { TeamMember } from "@/lib/demo-data";
import type { ResetPasscodeResult } from "@/features/team/components/passcode-reset-dialog";
import type { ModuleNavigationPolicy } from "@/features/modules/domain/module-navigation";
import { AccountRecovery } from "./account-recovery";

import { PayRatesSection } from "./pay-rates-section";
import { ShiftHoursCard } from "./shift-hours-card";
import { StoreHoursGrid } from "./store-hours-grid";

/**
 * Feature 023. A dedicated Settings tab -- same "own the full `<main>`,
 * driven by `tab` state" treatment every other section of this app already
 * has (there is no per-tab URL routing anywhere in this app, so "page not
 * modal" means this, not a new Next.js route). Composes existing pieces by
 * role; owns no state and calls no server actions itself except indirectly
 * through `PayRatesSection`. Manager-only sections are gated the same way
 * the app's nav already gates Team/Payroll (`isManager`, `!demoMode`).
 */
export function SettingsPage({
  isManager,
  demoMode,
  restaurantSlug,
  timeZone,
  operatingHours,
  shiftDefaults,
  todayIndex,
  onEditHours,
  onChangePasscode,
  onGoToTab,
  onSignOut,
  onBack,
  availableTabs,
  configurationStatus,
  recoveryUser,
  recoveryTeam = [],
  onResetPasscode,
  onRefreshModules,
  refreshingModules = false,
  refreshModulesFailed = false,
}: {
  isManager: boolean;
  demoMode: boolean;
  restaurantSlug: string;
  timeZone: string;
  operatingHours: DayHours[];
  shiftDefaults: ShiftDefaults;
  todayIndex: number;
  onEditHours: () => void;
  onChangePasscode: () => void;
  onGoToTab: (tab: "team" | "schedule") => void;
  onSignOut: () => void;
  onBack: () => void;
  availableTabs?: readonly AppTab[];
  configurationStatus?: ModuleNavigationPolicy["configurationStatus"];
  recoveryUser?: SignedInUser;
  recoveryTeam?: readonly TeamMember[];
  onResetPasscode?: (input: {
    targetProfileId: string;
    reason: string;
    newPasscode?: string;
  }) => Promise<ResetPasscodeResult>;
  onRefreshModules?: () => void;
  /** V2.0.15 F-01: a module refresh is in flight / did not settle in time. */
  refreshingModules?: boolean;
  refreshModulesFailed?: boolean;
}) {
  const [subview, setSubview] = useState<
    "main" | "locations" | "kiosks" | "print"
  >("main");
  // D7: the Kiosks entry is driven by the database's answer, never by the
  // legacy `isManager` role. Real mode only; demo keeps the Locations path.
  const { locations: kioskLocations } = useManageableKioskLocations(!demoMode);
  const showKiosks = !demoMode && kioskLocations.length > 0;
  const returnFocusToKiosks = useRef(false);
  useEffect(() => {
    if (subview === "main" && returnFocusToKiosks.current) {
      returnFocusToKiosks.current = false;
      document
        .querySelector<HTMLButtonElement>("#settings-kiosks button")
        ?.focus();
    }
  }, [subview]);
  const showPayRates = isManager && !demoMode;
  // Print Management is an owner-level setting (Review 4 board: "Owner only").
  const showPrint = recoveryUser?.designation === "owner";
  const showTeam = isManager && (availableTabs?.includes("team") ?? true);
  const showSchedule =
    isManager && (availableTabs?.includes("schedule") ?? true);
  // The Dashboard is system-required and not an operational module.
  const settingsOnly =
    availableTabs?.every((tab) => tab === "settings" || tab === "dashboard") ??
    false;
  const configFailed =
    configurationStatus && !["ok", "demo"].includes(configurationStatus);

  if (subview === "locations") {
    return (
      <LocationAdministration
        onBack={() => setSubview("main")}
        demoMode={demoMode}
      />
    );
  }

  if (subview === "print") {
    return <PrintManagementPage onBack={() => setSubview("main")} />;
  }

  if (subview === "kiosks") {
    return (
      <KioskManagementPage
        onBack={() => {
          returnFocusToKiosks.current = true;
          setSubview("main");
        }}
      />
    );
  }

  type NavItem = { href: string; label: string };
  const navGroups: { title: string; items: NavItem[] }[] = [
    {
      title: "Personal",
      items: [
        { href: "#settings-passcode", label: "Personal PIN" },
        ...(recoveryUser &&
        ["owner", "manager"].includes(recoveryUser.designation)
          ? [{ href: "#settings-recovery", label: "Account recovery" }]
          : []),
        { href: "#settings-appearance", label: "Appearance" },
      ],
    },
    {
      title: "This restaurant",
      items: [
        ...(isManager
          ? [{ href: "#settings-shift-hours", label: "Shift hours" }]
          : []),
        { href: "#settings-store-hours", label: "Store hours" },
        ...(isManager
          ? [{ href: "#settings-locations", label: "Locations" }]
          : []),
        ...(showKiosks ? [{ href: "#settings-kiosks", label: "Kiosks" }] : []),
      ],
    },
    {
      title: "Organization",
      items: [
        ...(showTeam ? [{ href: "#settings-team", label: "Team" }] : []),
        ...(showSchedule
          ? [{ href: "#settings-schedule", label: "Schedule" }]
          : []),
        ...(isManager && !demoMode
          ? [{ href: "#settings-reporting", label: "Reporting" }]
          : []),
        ...(showPayRates
          ? [{ href: "#settings-pay-rates", label: "Pay rates" }]
          : []),
      ],
    },
    {
      title: "Owner only",
      items: showPrint
        ? [{ href: "#settings-print", label: "Print Management" }]
        : [],
    },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button
          variant="secondary"
          size="icon"
          onClick={onBack}
          aria-label="Back"
        >
          <ArrowLeft aria-hidden="true" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
            Settings
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            The Monk&apos;s · {timeZone}
          </p>
        </div>
      </div>

      {settingsOnly ? (
        <Card>
          <CardContent className="flex flex-col gap-3 pt-5" role="status">
            <p>
              {configFailed
                ? "Module availability could not be verified for this location."
                : "No operational modules are enabled for this location."}
            </p>
            <p className="text-muted-foreground text-sm">
              {isManager
                ? "Authorized administrators can configure modules under Locations → Manage → Modules."
                : "Contact your manager to enable operational modules. Your account controls remain available below."}
            </p>
            {onRefreshModules ? (
              <Button
                variant="secondary"
                onClick={onRefreshModules}
                disabled={refreshingModules && !refreshModulesFailed}
                aria-busy={refreshingModules}
              >
                {refreshingModules && !refreshModulesFailed
                  ? "Checking availability…"
                  : refreshModulesFailed
                    ? "Try again"
                    : "Refresh module availability"}
              </Button>
            ) : null}
            {refreshModulesFailed ? (
              <p role="alert" className="text-destructive text-sm">
                Module availability could not be refreshed in time. Check your
                connection and try again.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
        <nav
          aria-label="Settings sections"
          className="hidden w-[220px] flex-none flex-col gap-4 lg:sticky lg:top-24 lg:flex"
        >
          {navGroups.map((group) => (
            <div key={group.title} className="flex flex-col gap-0.5">
              <p className="text-muted-foreground px-3.5 pb-1 text-[11px] font-semibold tracking-[0.14em] uppercase">
                {group.title}
              </p>
              {group.items.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="text-muted-foreground hover:bg-muted hover:text-foreground flex min-h-11 items-center rounded-xl px-3.5 text-sm font-medium"
                >
                  {item.label}
                </a>
              ))}
            </div>
          ))}
        </nav>

        <div className="min-w-0 flex-1 space-y-8">
          <SettingsGroup title="Personal">
            <div className="grid gap-5 xl:grid-cols-2">
              <Card id="settings-passcode">
                <CardHeader>
                  <h2 className="font-semibold">Personal PIN</h2>
                  <p className="text-muted-foreground mt-1 text-sm">
                    Used to sign in at every restaurant where you work.
                  </p>
                </CardHeader>
                <CardContent>
                  <button
                    onClick={onChangePasscode}
                    className="hover:bg-muted border-border flex min-h-13 w-full items-center gap-3 rounded-xl border px-3.5 text-left"
                  >
                    <KeyRound
                      className="text-muted-foreground size-[18px]"
                      aria-hidden="true"
                    />
                    <span className="flex-1 text-sm font-medium">
                      Change your passcode
                    </span>
                    <ChevronRight
                      className="text-muted-foreground size-4"
                      aria-hidden="true"
                    />
                  </button>
                </CardContent>
              </Card>

              <Card id="settings-appearance">
                <CardHeader className="flex flex-row items-center justify-between gap-4">
                  <h2 className="font-semibold">Appearance</h2>
                  <AppearanceSwitch />
                </CardHeader>
                <CardContent>
                  <button
                    onClick={onSignOut}
                    className="text-destructive hover:bg-destructive/10 flex min-h-13 w-full items-center gap-3 rounded-xl px-3.5 text-left"
                  >
                    <LogOut className="size-[18px]" aria-hidden="true" />
                    <span className="text-sm font-semibold">Sign out</span>
                  </button>
                </CardContent>
              </Card>
            </div>

            {recoveryUser && onResetPasscode ? (
              <AccountRecovery
                user={recoveryUser}
                team={recoveryTeam}
                onResetPasscode={onResetPasscode}
              />
            ) : null}
          </SettingsGroup>

          <SettingsGroup title="This restaurant">
            <div className="grid gap-5 xl:grid-cols-2">
              {isManager ? (
                <div id="settings-shift-hours">
                  <ShiftHoursCard
                    shiftDefaults={shiftDefaults}
                    onEdit={onEditHours}
                  />
                </div>
              ) : null}

              <Card
                id="settings-store-hours"
                className={isManager ? undefined : "xl:col-span-2"}
              >
                <CardHeader className="flex flex-row items-start justify-between gap-4">
                  <div>
                    <h2 className="font-semibold">Store hours</h2>
                    <p className="text-muted-foreground mt-1 text-sm">
                      What the countdown in the header counts down to.
                    </p>
                  </div>
                  {isManager ? (
                    <Button variant="secondary" size="sm" onClick={onEditHours}>
                      Edit hours
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent>
                  <StoreHoursGrid
                    hours={operatingHours}
                    todayIndex={todayIndex}
                  />
                </CardContent>
              </Card>
            </div>

            {isManager || showKiosks ? (
              <div className="grid gap-5 sm:grid-cols-2">
                {isManager ? (
                  <QuickLinkCard
                    id="settings-locations"
                    icon={MapPin}
                    title="Locations"
                    description="Manage restaurant branches, addresses, time zones and operating hours."
                    onClick={() => setSubview("locations")}
                  />
                ) : null}
                {showKiosks ? (
                  <QuickLinkCard
                    id="settings-kiosks"
                    icon={Tablet}
                    title="Kiosks"
                    description="Pair, rename, revoke and reassign clock-in tablets at your locations."
                    onClick={() => setSubview("kiosks")}
                  />
                ) : null}
              </div>
            ) : null}
          </SettingsGroup>

          {showTeam ||
          showSchedule ||
          (isManager && !demoMode) ||
          !demoMode ||
          showPayRates ? (
            <SettingsGroup title="Organization">
              {showTeam || showSchedule ? (
                <div className="grid gap-5 sm:grid-cols-2">
                  {showTeam ? (
                    <QuickLinkCard
                      id="settings-team"
                      icon={Users}
                      title="Team"
                      description="Rename, set designation, reset a passcode, link attendance."
                      onClick={() => onGoToTab("team")}
                    />
                  ) : null}
                  {showSchedule ? (
                    <QuickLinkCard
                      id="settings-schedule"
                      icon={CalendarDays}
                      title="Schedule"
                      description="Rarely touched mid-shift. Plan and publish the week here."
                      onClick={() => onGoToTab("schedule")}
                    />
                  ) : null}
                </div>
              ) : null}

              {isManager && !demoMode ? (
                <div id="settings-reporting">
                  <ReportingCenterEntry />
                </div>
              ) : null}

              {!demoMode ? (
                <div id="settings-system-administration">
                  <SystemAdministrationEntry />
                </div>
              ) : null}

              {showPayRates ? (
                <div id="settings-pay-rates">
                  <PayRatesSection restaurantSlug={restaurantSlug} />
                </div>
              ) : null}
            </SettingsGroup>
          ) : null}

          {showPrint ? (
            <SettingsGroup title="Owner only">
              <div id="settings-print">
                <QuickLinkCard
                  id="settings-print-card"
                  icon={Printer}
                  title="Print Management"
                  description="Paper size, orientation and optional sections for printed reports, saved in this browser."
                  onClick={() => setSubview("print")}
                />
              </div>
            </SettingsGroup>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SettingsGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4" aria-label={title}>
      <p className="text-muted-foreground text-[11px] font-semibold tracking-[0.14em] uppercase">
        {title}
      </p>
      {children}
    </section>
  );
}

function QuickLinkCard({
  id,
  icon: Icon,
  title,
  description,
  onClick,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <Card id={id} className="p-0">
      <button
        onClick={onClick}
        className="hover:bg-muted flex w-full items-center gap-4 rounded-2xl p-5 text-left"
      >
        <span className="bg-primary/10 text-primary grid size-12 flex-none place-items-center rounded-2xl">
          <Icon className="size-[21px]" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className="block text-base font-semibold"
            role="heading"
            aria-level={2}
          >
            {title}
          </span>
          <span className="text-muted-foreground mt-0.5 block text-sm">
            {description}
          </span>
        </span>
        <ChevronRight
          className="text-muted-foreground size-[18px] flex-none"
          aria-hidden="true"
        />
      </button>
    </Card>
  );
}
