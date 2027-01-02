"use client";

import { ReportPageSetupFor } from "@/features/print-management/components/print-layout-provider";
import Link from "next/link";
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Lock, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { buildReportingHref } from "@/features/reporting/domain/report-links";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  confirmPaymentAction,
  deleteDraftPaymentAction,
  editDraftPaymentAction,
  generatePayrollForEmployeesAction,
  getPayrollAccessAction,
  getPayrollDashboardAction,
  getPayrollGenerationEligibilityAction,
  getPayrollLedgerAction,
  getPayrollRateOptionsAction,
  listPayrollPeriodsAction,
  recordAdjustmentAction,
  recordPaymentAction,
  removePayrollRateOverrideAction,
  setPayrollDefaultRateAction,
  setPayrollRateOverrideAction,
  unconfirmPaymentAction,
  unlockPayrollPeriodAction,
  type BulkGeneratePayrollResult,
  type PayrollAccessView,
  type PayrollDashboard,
  type PayrollGenerationEligibility,
  type PayrollLedger,
  type PayrollRateOptions,
} from "@/features/payroll/actions/payroll-actions";
import { buildLedgerTimeline } from "@/features/payroll/domain/ledger-timeline";
import type {
  PayrollAdjustment,
  PayrollPayment,
  PayrollPeriod,
} from "@/features/payroll/data/payroll-data";
import { buildDisplayLabels } from "@/features/attendance/domain/attendance-report";
import { ReportLetterhead } from "@/components/print/report-letterhead";
import { CombinedStatementDialog } from "@/features/payroll/components/combined-statement-dialog";
import { PayrollBalancePanel } from "@/features/payroll/components/payroll-balance-panel";
import { PayrollKpiCards } from "@/features/payroll/components/payroll-kpi-cards";
import { PayrollPeriodGroups } from "@/features/payroll/components/payroll-period-groups";
import { PayrollPrintDialog } from "@/features/payroll/components/payroll-print-dialog";
import { buildPayrollLedgerLines } from "@/features/payroll/domain/calculate-payroll";
import { dollarsToCents } from "@/features/tips/domain/calculate-tip-splits";
import {
  payrollSingleFilename,
  triggerPrintWithFilename,
} from "@/lib/print-utils";
import { zonedWallTimeFromInstant } from "@/lib/timezone";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function money(cents: number) {
  return currency.format(cents / 100);
}

function centsToInputValue(cents: number | null): string {
  return cents === null ? "" : (cents / 100).toFixed(2);
}

export function monthLabel(periodMonth: string): string {
  const [year, month] = periodMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function Header({
  isOrgManager,
  canManage,
}: {
  isOrgManager?: boolean;
  canManage?: boolean;
}) {
  if (canManage) {
    // Managers get the Option 1k dashboard, which carries its own "Payroll" title (KPI cards).
    // This slim row keeps only what is not repeated there: the scope and the Reporting Center link.
    return (
      <div className="flex flex-wrap items-center gap-2">
        {isOrgManager ? (
          <Badge tone="neutral">Organization Scope</Badge>
        ) : (
          <Badge tone="accent">Location Scope</Badge>
        )}
        <Link
          href={buildReportingHref({ view: "payroll" })}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Open Payroll in Reporting Center
        </Link>
      </div>
    );
  }
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <Badge tone="accent">Module 6</Badge>
        <Badge tone="warning">Phase 5 of 5</Badge>
        {canManage ? (
          isOrgManager ? (
            <Badge tone="neutral">Organization Scope</Badge>
          ) : (
            <Badge tone="accent">Location Scope</Badge>
          )
        ) : null}
      </div>
      <h1 className="text-3xl font-semibold tracking-[-0.04em]">Payroll</h1>
      <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
        Generated payroll, recorded payments, manual adjustments, a dashboard,
        and printable/downloadable statements — all backed by real Supabase
        tables.
      </p>
      {canManage ? (
        <Link
          href={buildReportingHref({ view: "payroll" })}
          className={
            buttonVariants({ variant: "outline", size: "sm" }) + " mt-3"
          }
        >
          Open Payroll in Reporting Center
        </Link>
      ) : null}
    </div>
  );
}

/**
 * Feature 020, Phases 2-5. Real mode only -- demo mode parity is still
 * deliberately deferred (see Phase 2's build notes; unchanged reasoning).
 * A privileged viewer (owner/manager/assistant manager) manages rates,
 * generation, payments, and adjustments for everyone, and can print/export
 * any period's statement; a regular member sees a read-only view of their
 * own periods and their own confirmed payments/adjustments only, and can
 * print/export only their own -- exactly the same three-way access model
 * (all/self/unlinked) Feature 019 established for Attendance, resolved
 * server-side by `getPayrollAccessAction`, never guessed from `user.role`
 * client-side. Export reuses the identical `getPayrollLedgerAction` fetch
 * already scoped for the interactive ledger view -- there is no separate,
 * differently-authorized export action to audit.
 */
export function PayrollWorkspace({
  restaurantSlug,
  timeZone,
  onGoToPayRates,
  expectedContext,
}: {
  restaurantSlug: string;
  timeZone: string;
  /** Feature 026. Navigates to Settings > Pay Rates -- the dashboard's
   * own "Pay rates" button, distinct from `RateSettings` staying
   * rendered inline on this same tab too (unchanged). */
  onGoToPayRates: () => void;
  expectedContext?: unknown;
}) {
  const todayLocalDate = zonedWallTimeFromInstant(new Date(), timeZone).date;
  const [access, setAccess] = useState<PayrollAccessView | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [accessReloadKey, setAccessReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setAccessError(null);
      const result = await getPayrollAccessAction({
        restaurantSlug,
        expectedContext,
      });
      if (cancelled) return;
      if (!result.ok) {
        setAccessError(result.error);
        return;
      }
      setAccess(result.data);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [restaurantSlug, accessReloadKey, expectedContext]);

  if (accessError) {
    return (
      <div className="space-y-4">
        <Header />
        <ErrorPanel
          message={accessError}
          onRetry={() => setAccessReloadKey((key) => key + 1)}
        />
      </div>
    );
  }
  if (!access) {
    return (
      <div className="space-y-4">
        <Header />
        <p className="text-muted-foreground text-sm" aria-live="polite">
          Loading…
        </p>
      </div>
    );
  }
  if (access.scope === "unlinked") {
    return (
      <div className="space-y-4">
        <Header canManage={false} />
        <Card>
          <CardContent className="space-y-1.5 pt-4">
            <p className="text-sm font-semibold">
              Your account isn&apos;t linked to the attendance system yet.
            </p>
            <p className="text-muted-foreground text-sm">
              Payroll is generated from attendance hours, so it needs the same
              link. Ask a manager or owner to link your account from the Team
              tab.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }
  if (access.scope === "self") {
    const personLabel = access.person
      ? (buildDisplayLabels([access.person]).get(access.person.id) ??
        access.person.fullName)
      : "Your attendance";
    return (
      <div className="space-y-4">
        <Header canManage={false} />
        <SelfPayrollView
          restaurantSlug={restaurantSlug}
          todayLocalDate={todayLocalDate}
          personLabel={personLabel}
          timeZone={timeZone}
          expectedContext={expectedContext}
        />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {/* The dashboard is screen-only: only an open statement's own print area may print. */}
      <div className="print:hidden">
        <Header
          isOrgManager={access.isOrgManager}
          canManage={access.canManage}
        />
      </div>
      <PrivilegedPayrollView
        restaurantSlug={restaurantSlug}
        todayLocalDate={todayLocalDate}
        onGoToPayRates={onGoToPayRates}
        timeZone={timeZone}
        isOrgManager={access.isOrgManager}
        expectedContext={expectedContext}
      />
    </div>
  );
}

function PrivilegedPayrollView({
  restaurantSlug,
  todayLocalDate,
  onGoToPayRates,
  timeZone,
  isOrgManager,
  expectedContext,
}: {
  restaurantSlug: string;
  todayLocalDate: string;
  onGoToPayRates: () => void;
  timeZone: string;
  isOrgManager?: boolean;
  expectedContext?: unknown;
}) {
  const [rateOptions, setRateOptions] = useState<PayrollRateOptions | null>(
    null,
  );
  const [rateOptionsError, setRateOptionsError] = useState<string | null>(null);
  const [rateReloadKey, setRateReloadKey] = useState(0);

  // Feature 026: one fetch for the KPI cards, the grouped periods view,
  // AND the balance panel -- all three render from this same
  // `dashboard.periods` (each already carrying its own `balanceCents`),
  // rather than each independently re-fetching/re-deriving the same
  // data (the old flat `PeriodsTable` used to run its own separate
  // `listPayrollPeriodsAction` fetch alongside this one).
  const [dashboard, setDashboard] = useState<PayrollDashboard | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [dashboardReloadKey, setDashboardReloadKey] = useState(0);

  const [selectedPeriodId, setSelectedPeriodId] = useState<number | null>(null);
  const [showGenerateForm, setShowGenerateForm] = useState(false);
  // Feature 030 bug fix: `undefined` means the dialog is closed; a
  // present-but-possibly-undefined `neonUserId` distinguishes the
  // toolbar's "no preselection" entry point from a person row's "print
  // just this person" one.
  const [printDialogState, setPrintDialogState] = useState<{
    neonUserId?: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setRateOptionsError(null);
      const result = await getPayrollRateOptionsAction({
        restaurantSlug,
        expectedContext,
      });
      if (cancelled) return;
      if (!result.ok) {
        setRateOptionsError(result.error);
        return;
      }
      setRateOptions(result.data);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [restaurantSlug, rateReloadKey, expectedContext]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setDashboardError(null);
      const result = await getPayrollDashboardAction({
        restaurantSlug,
        todayLocalDate,
        expectedContext,
      });
      if (cancelled) return;
      if (!result.ok) {
        setDashboardError(result.error);
        return;
      }
      setDashboard(result.data);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [restaurantSlug, todayLocalDate, dashboardReloadKey, expectedContext]);

  function reloadEverything() {
    setRateReloadKey((key) => key + 1);
    setDashboardReloadKey((key) => key + 1);
  }

  return (
    <>
      {dashboardError ? (
        <ErrorPanel
          message={dashboardError}
          onRetry={() => setDashboardReloadKey((key) => key + 1)}
        />
      ) : !dashboard ? (
        <p className="text-muted-foreground text-sm" aria-live="polite">
          Loading dashboard…
        </p>
      ) : (
        <div className="print:hidden">
          <PayrollKpiCards
            dashboard={dashboard}
            users={rateOptions?.users ?? []}
            onGoToPayRates={onGoToPayRates}
            onToggleGenerate={() => setShowGenerateForm(true)}
            onOpenPrintDialog={() => setPrintDialogState({})}
          />
        </div>
      )}

      {showGenerateForm ? (
        <GenerateFormDialog onClose={() => setShowGenerateForm(false)}>
          {rateOptionsError ? (
            <ErrorPanel
              message={rateOptionsError}
              onRetry={() => setRateReloadKey((key) => key + 1)}
            />
          ) : !rateOptions ? (
            <p className="text-muted-foreground text-sm" aria-live="polite">
              Loading team…
            </p>
          ) : (
            <GenerateForm
              restaurantSlug={restaurantSlug}
              users={rateOptions.users}
              isOrgManager={isOrgManager}
              expectedContext={expectedContext}
              // Deliberately doesn't close the dialog -- a bulk generate
              // can partially succeed, and the manager needs to actually
              // see GenerateForm's own generated/skipped/failed summary
              // before it's dismissed, not have it vanish the instant the
              // request resolves. The manager closes it themselves via
              // GenerateFormDialog's own close button once they're done.
              onGenerated={reloadEverything}
            />
          )}
        </GenerateFormDialog>
      ) : null}

      {dashboard ? (
        <div className="grid items-start gap-4.5 xl:grid-cols-[1fr_360px] print:hidden">
          <PayrollPeriodGroups
            restaurantSlug={restaurantSlug}
            periods={dashboard.periods}
            users={rateOptions?.users ?? []}
            onChanged={reloadEverything}
            selectedPeriodId={selectedPeriodId}
            onSelectPeriod={setSelectedPeriodId}
            expectedContext={expectedContext}
            onPrintPerson={(neonUserId) => setPrintDialogState({ neonUserId })}
          />
          <PayrollBalancePanel
            periods={dashboard.periods}
            users={rateOptions?.users ?? []}
          />
        </div>
      ) : null}

      {printDialogState && dashboard ? (
        <PayrollPrintDialog
          periods={dashboard.periods}
          users={rateOptions?.users ?? []}
          defaultNeonUserId={printDialogState.neonUserId}
          onClose={() => setPrintDialogState(null)}
        />
      ) : null}

      {selectedPeriodId !== null ? (
        <PeriodLedgerPanel
          restaurantSlug={restaurantSlug}
          periodId={selectedPeriodId}
          readOnly={false}
          onChanged={reloadEverything}
          timeZone={timeZone}
          expectedContext={expectedContext}
          onClose={() => setSelectedPeriodId(null)}
          personLabel={(() => {
            const selectedPeriod = dashboard?.periods.find(
              (period) => period.id === selectedPeriodId,
            );
            const label = selectedPeriod
              ? buildDisplayLabels(rateOptions?.users ?? []).get(
                  selectedPeriod.neonUserId,
                )
              : undefined;
            return label ?? "This person";
          })()}
        />
      ) : null}
    </>
  );
}

function SelfPayrollView({
  restaurantSlug,
  todayLocalDate,
  personLabel,
  timeZone,
  expectedContext,
}: {
  restaurantSlug: string;
  todayLocalDate: string;
  personLabel: string;
  timeZone: string;
  expectedContext?: unknown;
}) {
  const [periods, setPeriods] = useState<PayrollPeriod[] | null>(null);
  const [periodsError, setPeriodsError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedPeriodId, setSelectedPeriodId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setPeriodsError(null);
      const result = await listPayrollPeriodsAction({
        restaurantSlug,
        expectedContext,
      });
      if (cancelled) return;
      if (!result.ok) {
        setPeriodsError(result.error);
        return;
      }
      setPeriods(result.data);
      if (result.data.length > 0 && selectedPeriodId === null) {
        setSelectedPeriodId(result.data[0].id);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantSlug, reloadKey, expectedContext]);

  if (periodsError) {
    return (
      <ErrorPanel
        message={periodsError}
        onRetry={() => setReloadKey((key) => key + 1)}
      />
    );
  }
  if (!periods) {
    return (
      <p className="text-muted-foreground text-sm" aria-live="polite">
        Loading…
      </p>
    );
  }
  if (periods.length === 0) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            My Payroll
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            View your monthly attendance hours, gross compensation, and payment
            history.
          </p>
        </div>
        <p className="text-muted-foreground text-sm">
          No payroll has been generated for you yet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          My Payroll
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          View your monthly attendance hours, gross compensation, and payment
          history.
        </p>
      </div>
      <PayrollDashboardTiles
        restaurantSlug={restaurantSlug}
        todayLocalDate={todayLocalDate}
        scope="self"
        users={[]}
        reloadKey={reloadKey}
        expectedContext={expectedContext}
      />
      <Card>
        <CardContent className="pt-4">
          <Label htmlFor="self-period-select">Month</Label>
          <Select
            id="self-period-select"
            value={selectedPeriodId ?? ""}
            onChange={(event) =>
              setSelectedPeriodId(Number(event.target.value))
            }
            className="mt-1 w-56"
          >
            {periods.map((period) => (
              <option key={period.id} value={period.id}>
                {monthLabel(period.periodMonth)}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>
      {selectedPeriodId !== null ? (
        <PeriodLedgerPanel
          restaurantSlug={restaurantSlug}
          periodId={selectedPeriodId}
          readOnly
          onChanged={() => setReloadKey((key) => key + 1)}
          personLabel={personLabel}
          timeZone={timeZone}
          expectedContext={expectedContext}
        />
      ) : null}
    </div>
  );
}

function ErrorPanel({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
        <p className="text-destructive text-sm" aria-live="polite">
          {message}
        </p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}

/**
 * Feature 020 Phase 4. Read-only -- fetches `getPayrollDashboardAction`
 * and renders it, nothing more; no form, no mutation anywhere in this
 * component. `scope="all"` shows the org-wide two tiles plus a
 * per-person table; `scope="self"` shows the same fetch's data (the
 * server already scoped `perPerson` down to one entry via RLS, the exact
 * same pattern the ledger panel already uses) collapsed to that one
 * person's own numbers -- never a second, differently-scoped fetch.
 */
function PayrollDashboardTiles({
  restaurantSlug,
  todayLocalDate,
  scope,
  users,
  reloadKey,
  expectedContext,
}: {
  restaurantSlug: string;
  todayLocalDate: string;
  scope: "all" | "self";
  users: { id: number; fullName: string; role: string }[];
  reloadKey: number;
  expectedContext?: unknown;
}) {
  const [dashboard, setDashboard] = useState<PayrollDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [localReloadKey, setLocalReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setError(null);
      const result = await getPayrollDashboardAction({
        restaurantSlug,
        todayLocalDate,
        expectedContext,
      });
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDashboard(result.data);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [
    restaurantSlug,
    todayLocalDate,
    reloadKey,
    localReloadKey,
    expectedContext,
  ]);

  if (error) {
    return (
      <ErrorPanel
        message={error}
        onRetry={() => setLocalReloadKey((key) => key + 1)}
      />
    );
  }
  if (!dashboard) {
    return (
      <p className="text-muted-foreground text-sm" aria-live="polite">
        Loading dashboard…
      </p>
    );
  }

  if (scope === "self") {
    const own = dashboard.perPerson[0] ?? null;
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <BalanceTile
          label="Your balance"
          value={money(own?.balanceCents ?? 0)}
          emphasize
        />
        <BalanceTile
          label="Generated last month"
          value={money(dashboard.previousMonthGeneratedCents)}
        />
        <BalanceTile
          label="Total generated (all-time)"
          value={money(own?.totalGeneratedCents ?? 0)}
        />
      </div>
    );
  }

  const displayLabels = buildDisplayLabels(users);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <BalanceTile
          label="Total balance still owed"
          value={money(dashboard.totalBalanceOwedCents)}
          emphasize
        />
        <BalanceTile
          label="Generated last month"
          value={money(dashboard.previousMonthGeneratedCents)}
        />
      </div>
      {dashboard.perPerson.length > 0 ? (
        <Card>
          <CardHeader>
            <h2 className="font-semibold">Balance per person</h2>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead>
                  <tr className="text-muted-foreground border-border border-b text-xs uppercase">
                    <th className="py-1.5 pr-3 font-medium">Person</th>
                    <th className="py-1.5 pr-3 font-medium">
                      Total payroll (all-time)
                    </th>
                    <th className="py-1.5 font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {dashboard.perPerson.map((person) => (
                    <tr key={person.neonUserId}>
                      <td className="py-1.5 pr-3">
                        {displayLabels.get(person.neonUserId) ??
                          `Neon #${person.neonUserId}`}
                      </td>
                      <td className="py-1.5 pr-3 font-mono">
                        {money(person.totalGeneratedCents)}
                      </td>
                      <td className="py-1.5 font-mono">
                        {money(person.balanceCents)}
                        {person.balanceCents <= 0 ? (
                          <Badge tone="accent" className="ml-1.5">
                            Paid ✓
                          </Badge>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

// Feature 023: exported so Settings' Pay Rates section can reuse this
// exact rate-configuration UI (org default + per-person overrides)
// instead of building a second one -- Settings never touches anything
// else in this file (no ledger/balance/payment code).
export function RateSettings({
  restaurantSlug,
  options,
  onChanged,
  isOrgManager,
  expectedContext,
}: {
  restaurantSlug: string;
  options: PayrollRateOptions;
  onChanged: () => void;
  isOrgManager?: boolean;
  expectedContext?: unknown;
}) {
  const [defaultInput, setDefaultInput] = useState(
    centsToInputValue(options.defaultRateCents),
  );
  const [defaultError, setDefaultError] = useState("");
  const [defaultPending, setDefaultPending] = useState(false);

  async function saveDefault(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDefaultError("");
    let rateCents: number;
    try {
      rateCents = dollarsToCents(defaultInput);
    } catch (error) {
      setDefaultError(
        error instanceof Error ? error.message : "Enter a valid rate.",
      );
      return;
    }
    setDefaultPending(true);
    try {
      const result = await setPayrollDefaultRateAction({
        restaurantSlug,
        rateCents,
        expectedContext,
      });
      if (!result.ok) {
        setDefaultError(result.error);
        return;
      }
      onChanged();
    } finally {
      setDefaultPending(false);
    }
  }

  const displayLabels = buildDisplayLabels(options.users);
  const overrideByUser = new Map(
    options.overrides.map((override) => [
      override.neonUserId,
      override.rateCents,
    ]),
  );

  return (
    <Card>
      <CardHeader>
        <h2 className="font-semibold">Pay rates</h2>
      </CardHeader>
      <CardContent className="space-y-4 pt-0">
        {isOrgManager === false ? (
          <p className="text-muted-foreground text-xs">
            Compensation rates and overrides are configured at the organization
            level.
          </p>
        ) : null}
        <form onSubmit={saveDefault} className="flex items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="default-rate">Organization default ($/hr)</Label>
            <Input
              id="default-rate"
              inputMode="decimal"
              value={defaultInput}
              disabled={isOrgManager === false}
              onChange={(event) => setDefaultInput(event.target.value)}
              placeholder="10.00"
              className="w-32"
            />
          </div>
          <Button
            type="submit"
            disabled={defaultPending || isOrgManager === false}
            size="sm"
          >
            {defaultPending ? "Saving…" : "Save default"}
          </Button>
        </form>
        {defaultError ? (
          <p className="text-destructive text-sm" aria-live="polite">
            {defaultError}
          </p>
        ) : null}

        <div className="divide-border divide-y">
          {options.users.map((user) => (
            <RateOverrideRow
              key={user.id}
              restaurantSlug={restaurantSlug}
              label={displayLabels.get(user.id) ?? user.fullName}
              neonUserId={user.id}
              currentRateCents={overrideByUser.get(user.id) ?? null}
              onChanged={onChanged}
              isOrgManager={isOrgManager}
              expectedContext={expectedContext}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function RateOverrideRow({
  restaurantSlug,
  label,
  neonUserId,
  currentRateCents,
  onChanged,
  isOrgManager,
  expectedContext,
}: {
  restaurantSlug: string;
  label: string;
  neonUserId: number;
  currentRateCents: number | null;
  onChanged: () => void;
  isOrgManager?: boolean;
  expectedContext?: unknown;
}) {
  const [value, setValue] = useState(centsToInputValue(currentRateCents));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function save() {
    setError("");
    let rateCents: number;
    try {
      rateCents = dollarsToCents(value);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enter a valid rate.");
      return;
    }
    setPending(true);
    try {
      const result = await setPayrollRateOverrideAction({
        restaurantSlug,
        neonUserId,
        rateCents,
        expectedContext,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onChanged();
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    setError("");
    setPending(true);
    try {
      const result = await removePayrollRateOverrideAction({
        restaurantSlug,
        neonUserId,
        expectedContext,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setValue("");
      onChanged();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 py-2 text-sm">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <Input
        aria-label={`${label}'s hourly rate override`}
        inputMode="decimal"
        value={value}
        disabled={pending || isOrgManager === false}
        onChange={(event) => setValue(event.target.value)}
        placeholder="uses default"
        className="w-28"
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={save}
        disabled={pending || isOrgManager === false}
      >
        Save
      </Button>
      {currentRateCents !== null ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={remove}
          disabled={pending || isOrgManager === false}
        >
          Remove
        </Button>
      ) : null}
      {error ? (
        <span className="text-destructive w-full text-xs">{error}</span>
      ) : null}
    </div>
  );
}

/**
 * Bug fix: Generate Payroll used to expand `GenerateForm` inline below
 * the page (`showGenerateForm`'s old placement); it now opens as a
 * proper modal dialog, reusing this codebase's one existing modal
 * convention -- a `fixed inset-0` overlay + `Card` with
 * `role="dialog" aria-modal="true"` -- exactly the pattern
 * `PayrollPrintDialog`/`CombinedStatementDialog` already use. There is
 * no shadcn `Dialog` primitive anywhere in this codebase to reach for
 * instead. `GenerateForm` itself no longer owns any `Card`/header
 * chrome -- this component supplies all of it, so the same form content
 * could in principle be reused in a non-modal context too.
 */
function GenerateFormDialog({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-xs sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <Card
        role="dialog"
        aria-modal="true"
        aria-label="Generate Payroll"
        className="border-border bg-card flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden shadow-2xl"
      >
        <CardHeader className="flex flex-none flex-row items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">Generate Payroll</h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X className="size-5" />
          </Button>
        </CardHeader>
        <CardContent className="overflow-y-auto">{children}</CardContent>
      </Card>
    </div>
  );
}

/**
 * Feature: bulk payroll generation. One employee, an arbitrary subset,
 * or all of them, all through the same `generatePayrollForEmployeesAction`
 * call -- the UI's only job is deciding which `neonUserIds` to send.
 * Reads the month's existing-payroll status via
 * `getPayrollGenerationEligibilityAction` up front so a manager sees
 * "already generated" before committing, and defaults the checklist to
 * exactly the employees who don't have one yet (not to nobody, and not
 * to everybody including already-done ones) -- the common case needs
 * zero manual deselection.
 */
function GenerateForm({
  restaurantSlug,
  users,
  onGenerated,
  isOrgManager,
  expectedContext,
}: {
  restaurantSlug: string;
  users: { id: number; fullName: string; role: string }[];
  onGenerated: () => void;
  isOrgManager?: boolean;
  expectedContext?: unknown;
}) {
  const displayLabels = buildDisplayLabels(users);
  const [month, setMonth] = useState("");
  const [eligibility, setEligibility] = useState<
    PayrollGenerationEligibility[] | null
  >(null);
  const [eligibilityError, setEligibilityError] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<BulkGeneratePayrollResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setEligibility(null);
      setEligibilityError("");
      setResult(null);
      if (!month) return;
      const response = await getPayrollGenerationEligibilityAction({
        restaurantSlug,
        periodMonth: `${month}-01`,
        expectedContext,
      });
      if (cancelled) return;
      if (!response.ok) {
        setEligibilityError(response.error);
        return;
      }
      setEligibility(response.data);
      setSelected(
        new Set(
          response.data
            .filter(
              (person) =>
                !person.alreadyGenerated &&
                (isOrgManager || !person.multiLocation),
            )
            .map((person) => person.neonUserId),
        ),
      );
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [restaurantSlug, month, isOrgManager, expectedContext]);

  function toggle(neonUserId: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(neonUserId)) next.delete(neonUserId);
      else next.add(neonUserId);
      return next;
    });
  }

  const allSelected =
    eligibility !== null &&
    eligibility.length > 0 &&
    selected.size === eligibility.length;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    if (!month || selected.size === 0) {
      setError("Choose a month and at least one employee.");
      return;
    }
    setPending(true);
    try {
      const response = await generatePayrollForEmployeesAction({
        restaurantSlug,
        neonUserIds: [...selected],
        periodMonth: `${month}-01`,
        expectedContext,
      });
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setResult(response.data);
      // Deliberately doesn't close the form (that's the parent's
      // onToggleGenerate) -- the manager needs to actually see the
      // generated/skipped/failed counts below, not have them vanish the
      // instant the request resolves.
      onGenerated();
    } finally {
      setPending(false);
    }
  }

  const submitLabel = pending
    ? "Generating…"
    : allSelected && eligibility && eligibility.length > 1
      ? "Generate Payroll for All Employees"
      : selected.size > 1
        ? `Generate Payroll for ${selected.size} Employees`
        : "Generate Payroll";

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="generate-month">Month</Label>
          <Input
            id="generate-month"
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className="w-40"
          />
        </div>

        {!month ? null : eligibilityError ? (
          <p className="text-destructive text-sm" aria-live="polite">
            {eligibilityError}
          </p>
        ) : !eligibility ? (
          <p className="text-muted-foreground text-sm" aria-live="polite">
            Checking existing payroll…
          </p>
        ) : eligibility.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No eligible employees.
          </p>
        ) : (
          <fieldset className="space-y-2">
            <div className="flex items-center justify-between">
              <legend className="text-sm font-medium">Employees</legend>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  className="text-primary underline"
                  onClick={() =>
                    setSelected(
                      new Set(
                        eligibility
                          .filter(
                            (person) => isOrgManager || !person.multiLocation,
                          )
                          .map((person) => person.neonUserId),
                      ),
                    )
                  }
                >
                  Select All
                </button>
                <button
                  type="button"
                  className="text-muted-foreground underline"
                  onClick={() => setSelected(new Set())}
                >
                  Clear All
                </button>
              </div>
            </div>
            <div className="border-border grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border p-2 sm:grid-cols-2">
              {eligibility.map((person) => {
                const isBlocked =
                  !isOrgManager && Boolean(person.multiLocation);
                return (
                  <label
                    key={person.neonUserId}
                    className="flex items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(person.neonUserId)}
                      onChange={() => toggle(person.neonUserId)}
                      disabled={isBlocked}
                      className="accent-[var(--primary)]"
                    />
                    <span
                      className={
                        person.alreadyGenerated || isBlocked
                          ? "text-muted-foreground"
                          : undefined
                      }
                    >
                      {displayLabels.get(person.neonUserId) ?? person.fullName}
                    </span>
                    {person.alreadyGenerated ? (
                      <Badge tone="neutral">Already generated</Badge>
                    ) : null}
                    {person.multiLocation ? (
                      <Badge tone="warning">Multi-location (Org only)</Badge>
                    ) : null}
                  </label>
                );
              })}
            </div>
            <p className="text-muted-foreground text-xs">
              {selected.size} of {eligibility.length} selected
            </p>
          </fieldset>
        )}

        {error ? (
          <p className="text-destructive text-sm" aria-live="polite">
            {error}
          </p>
        ) : null}

        <Button
          type="submit"
          disabled={pending || !month || selected.size === 0}
        >
          {submitLabel}
        </Button>
      </form>

      {result ? (
        <div
          className="border-border bg-secondary space-y-1.5 rounded-xl border p-3 text-sm"
          aria-live="polite"
        >
          <p className="font-semibold">Payroll Generated</p>
          <p className="text-muted-foreground">
            {result.successful.length} generated · {result.skipped.length}{" "}
            already existed · {result.failed.length} failed
          </p>
          {result.failed.length > 0 ? (
            <ul className="space-y-0.5 text-xs">
              {result.failed.map((failure) => (
                <li key={failure.neonUserId} className="text-destructive">
                  {displayLabels.get(failure.neonUserId) ??
                    `Employee #${failure.neonUserId}`}
                  : {failure.error}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function formatPaymentDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Feature 020 Phase 5. Quotes a CSV field only when it needs it (contains
// a comma, quote, or newline), doubling any internal quotes -- the
// standard RFC 4180 escaping rule, hand-rolled here rather than pulling
// in a CSV library for one function's worth of logic.
function csvField(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

// No new dependency for the download itself either -- a Blob and a
// throwaway anchor click, the same technique this codebase already
// avoids adding a library for anywhere else it needs a client-side file
// save.
function downloadCsv(filename: string, csvContent: string) {
  // A leading BOM so Excel opens the UTF-8 file with special characters
  // (an em dash in "Payment — comment", say) displaying correctly instead
  // of mojibake -- CSV has no built-in encoding declaration, and Excel
  // specifically defaults to the system codepage without one.
  const blob = new Blob(["﻿" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Bug fix: the fixed-overlay + `Card` modal shell for the ledger,
 * reusing the exact same pattern `GenerateFormDialog`/
 * `PayrollPrintDialog`/`CombinedStatementDialog` already use -- see
 * those for why this codebase never reaches for a second modal system.
 * A separate component (rather than folding this into
 * `PeriodLedgerPanel` itself) because it's used identically across
 * that component's error/loading/success states -- there is a real
 * close button available even while the ledger is still loading or
 * failed to load, not just once it's ready.
 */
function LedgerDialog({
  onClose,
  ariaLabel,
  children,
}: {
  onClose: () => void;
  ariaLabel: string;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-xs sm:p-6 print:static print:inset-auto print:h-auto print:overflow-visible print:bg-transparent print:p-0 print:backdrop-blur-none"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <Card
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className="border-border bg-card flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden shadow-2xl print:max-h-none print:w-full print:max-w-none print:overflow-visible print:border-none print:shadow-none"
      >
        {children}
      </Card>
    </div>
  );
}

/**
 * Feature 020 Phase 3. The ledger for one period -- balance, every
 * payment, every adjustment -- and, for a privileged (non-readOnly)
 * viewer, the forms/actions that write to it. `readOnly` is the only
 * thing that differs between the privileged and self-service render:
 * the data itself already arrives correctly scoped by
 * `getPayrollLedgerAction` (privileged sees both payment statuses and
 * everyone's adjustments; self sees only their own confirmed payments
 * and their own adjustments, via RLS, not a client-side filter here).
 *
 * Bug fix: `onClose`, when provided, renders this inside `LedgerDialog`
 * as a modal (the privileged "click a period row" entry point) instead
 * of expanding inline at the bottom of the page. Omitted entirely for
 * the self-service view (`SelfPayrollView`), where the ledger already
 * *is* the page's own primary content, selected via a month dropdown --
 * not a triggered popup, so it stays a plain inline `Card` there,
 * unchanged from before.
 */
function PeriodLedgerPanel({
  restaurantSlug,
  periodId,
  readOnly,
  onChanged,
  personLabel,
  timeZone,
  onClose,
  expectedContext,
}: {
  restaurantSlug: string;
  periodId: number;
  readOnly: boolean;
  onChanged: () => void;
  personLabel: string;
  timeZone: string;
  onClose?: () => void;
  expectedContext?: unknown;
}) {
  const [ledger, setLedger] = useState<PayrollLedger | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [showCombinedStatement, setShowCombinedStatement] = useState(false);
  const [showUnlockDialog, setShowUnlockDialog] = useState(false);
  // Bug fix: which confirmed payment (if any) the manager is currently
  // unconfirming -- lifted up here rather than kept as local state
  // inside PaymentRow, since UnconfirmPaymentDialog is a fixed-overlay
  // modal and a <tr>/<tbody> can only legally contain more table rows;
  // rendering a modal as a row's own child would be invalid HTML that
  // the browser silently restructures. One dialog, rendered once here,
  // targeting whichever row's button was clicked.
  const [unconfirmingPaymentId, setUnconfirmingPaymentId] = useState<
    number | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setError(null);
      const result = await getPayrollLedgerAction({
        restaurantSlug,
        periodId,
        expectedContext,
      });
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setLedger(result.data);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [restaurantSlug, periodId, reloadKey, expectedContext]);

  function refresh() {
    setReloadKey((key) => key + 1);
    onChanged();
  }

  if (error) {
    const errorContent = (
      <ErrorPanel
        message={error}
        onRetry={() => setReloadKey((key) => key + 1)}
      />
    );
    return onClose ? (
      <LedgerDialog onClose={onClose} ariaLabel="Payroll Ledger">
        <CardContent className="p-6">{errorContent}</CardContent>
      </LedgerDialog>
    ) : (
      errorContent
    );
  }
  if (!ledger) {
    const loadingContent = (
      <p className="text-muted-foreground text-sm" aria-live="polite">
        Loading ledger…
      </p>
    );
    return onClose ? (
      <LedgerDialog onClose={onClose} ariaLabel="Payroll Ledger">
        <CardContent className="p-6">{loadingContent}</CardContent>
      </LedgerDialog>
    ) : (
      loadingContent
    );
  }

  const { period, payments, adjustments, balance, organizationName } = ledger;

  // Confirmed only, matching the balance figure itself -- a printed or
  // exported statement is a finalized document, never showing money that
  // could still change. The exact same line list feeds both the print
  // view and the CSV, so the two formats can never disagree.
  const confirmedPayments = payments.filter(
    (payment) => payment.status === "confirmed",
  );
  const ledgerLines = buildPayrollLedgerLines({
    grossCents: period.grossCents,
    periodMonth: period.periodMonth,
    confirmedPayments: confirmedPayments.map((payment) => ({
      paymentDate: payment.paymentDate,
      amountCents: payment.amountCents,
      comment: payment.comment,
    })),
    adjustments: adjustments.map((adjustment) => ({
      createdAt: adjustment.createdAt,
      deltaCents: adjustment.deltaCents,
      reason: adjustment.reason,
    })),
  });
  const printAreaId = `payroll-print-statement-${period.id}`;

  function printStatement() {
    triggerPrintWithFilename(
      payrollSingleFilename(personLabel, {
        year: Number(period.periodMonth.slice(0, 4)),
        month: Number(period.periodMonth.slice(5, 7)),
      }),
    );
  }

  function downloadStatementCsv() {
    const rows: (string | number)[][] = [
      [organizationName],
      ["Payroll Statement"],
      [personLabel],
      [monthLabel(period.periodMonth)],
      [],
      ["Date", "Description", "Amount", "Running balance"],
      ...ledgerLines.map((line) => [
        line.date,
        line.description,
        (line.amountCents / 100).toFixed(2),
        (line.runningBalanceCents / 100).toFixed(2),
      ]),
      [],
      ["Final balance", "", "", (balance.balanceCents / 100).toFixed(2)],
      ...(balance.fullyPaid ? [["Status", "Paid"]] : []),
    ];
    const csv = rows.map((row) => row.map(csvField).join(",")).join("\r\n");
    const safeName = personLabel.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    downloadCsv(`payroll-${safeName}-${period.periodMonth}.csv`, csv);
  }

  const isLocked = period.status === "locked";

  const cardHeader = (
    <CardHeader className="flex flex-none flex-row flex-wrap items-center justify-between gap-2 print:hidden">
      <div className="flex items-center gap-2">
        <h2 className="font-semibold">
          {monthLabel(period.periodMonth)} ledger
        </h2>
        {isLocked ? (
          <Badge tone="neutral">
            <Lock className="size-3" aria-hidden="true" />
            Ledger Locked
          </Badge>
        ) : null}
      </div>
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowCombinedStatement(true)}
        >
          Combined statement
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={printStatement}
        >
          Print statement
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={downloadStatementCsv}
        >
          Download CSV
        </Button>
        {!readOnly && isLocked ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-destructive/40 text-destructive hover:bg-destructive/10"
            onClick={() => setShowUnlockDialog(true)}
          >
            Unlock Ledger
          </Button>
        ) : null}
        {onClose ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X className="size-4" />
          </Button>
        ) : null}
      </div>
    </CardHeader>
  );

  const cardContent = (
    <CardContent className="flex-1 space-y-4 overflow-y-auto pt-0 print:hidden">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <BalanceTile label="Generated" value={money(balance.grossCents)} />
        <BalanceTile
          label="Confirmed paid"
          value={money(balance.confirmedPaymentsCents)}
        />
        <BalanceTile
          label="Adjustments (credit reduces balance)"
          value={money(balance.adjustmentsCents)}
        />
        <BalanceTile
          label="Balance"
          value={money(balance.balanceCents)}
          emphasize
        />
      </div>
      {balance.draftPaymentsCents > 0 ? (
        <p className="text-muted-foreground text-xs">
          {money(balance.draftPaymentsCents)} recorded but not yet confirmed --
          not reflected in the balance above until confirmed.
        </p>
      ) : null}
      {balance.fullyPaid ? <Badge tone="accent">Paid ✓</Badge> : null}

      <LedgerTimeline
        grossCents={balance.grossCents}
        generatedAt={period.generatedAt}
        payments={payments}
        adjustments={adjustments}
        balanceCents={balance.balanceCents}
      />

      <div>
        <h3 className="mb-2 text-sm font-semibold">Payments</h3>
        {payments.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No payments recorded{readOnly ? " yet" : ""}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-xs uppercase">
                  <th className="py-1.5 pr-3 font-medium">Date</th>
                  <th className="py-1.5 pr-3 font-medium">Amount</th>
                  <th className="py-1.5 pr-3 font-medium">Status</th>
                  <th className="py-1.5 pr-3 font-medium">Comment</th>
                  {readOnly ? null : (
                    <th className="py-1.5 font-medium">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {payments.map((payment) => (
                  <PaymentRow
                    key={payment.id}
                    restaurantSlug={restaurantSlug}
                    payment={payment}
                    readOnly={readOnly}
                    onChanged={refresh}
                    onUnconfirmClick={() =>
                      setUnconfirmingPaymentId(payment.id)
                    }
                    expectedContext={expectedContext}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Adjustments</h3>
        {adjustments.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No adjustments recorded.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-xs uppercase">
                  <th className="py-1.5 pr-3 font-medium">Date</th>
                  <th className="py-1.5 pr-3 font-medium">Effect on balance</th>
                  <th className="py-1.5 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {adjustments.map((adjustment) => (
                  <tr key={adjustment.id}>
                    <td className="py-1.5 pr-3">
                      {formatPaymentDate(adjustment.createdAt.slice(0, 10))}
                    </td>
                    <td className="py-1.5 pr-3 font-mono">
                      {/* Stored sign: balance = gross - payments - adjustments, so a positive
                          stored amount LOWERS the balance owed and a negative one raises it. */}
                      {adjustment.deltaCents > 0 ? "−" : "+"}
                      {money(Math.abs(adjustment.deltaCents))}
                      <span className="text-muted-foreground ml-2 font-sans text-xs">
                        {adjustment.deltaCents > 0
                          ? "reduces balance owed"
                          : "increases balance owed"}
                      </span>
                    </td>
                    <td className="py-1.5">{adjustment.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {readOnly ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <RecordPaymentForm
            restaurantSlug={restaurantSlug}
            periodId={period.id}
            onRecorded={refresh}
            expectedContext={expectedContext}
          />
          <RecordAdjustmentForm
            restaurantSlug={restaurantSlug}
            periodId={period.id}
            onRecorded={refresh}
            expectedContext={expectedContext}
          />
        </div>
      )}
    </CardContent>
  );

  // Printed/exported statement -- hidden on screen (`hidden
  // print:block`), shown only when printing. `cardHeader`/`cardContent`
  // are both `print:hidden`, so "Print statement" produces just this
  // document, not a screenshot of the whole tab (or dialog chrome) or
  // its own on-screen controls. Built from the exact same `ledgerLines`
  // the CSV download uses, so the two formats can never show different
  // numbers for the same period.
  const printArea = (
    <div
      id={printAreaId}
      className={showCombinedStatement ? "hidden" : "hidden print:block"}
    >
      <ReportPageSetupFor templateId="payroll-statement" />
      <ReportLetterhead
        reportTitle="Payroll Compensation Statement"
        employeeName={personLabel}
        periodName={monthLabel(period.periodMonth)}
      />
      <table className="print-timesheet-table mt-6 w-full text-left text-sm">
        <thead>
          <tr className="border-b border-black">
            <th className="py-1 pr-4 font-medium">Date</th>
            <th className="py-1 pr-4 font-medium">Description</th>
            <th className="py-1 pr-4 text-right font-medium">Amount</th>
            <th className="py-1 text-right font-medium">Balance</th>
          </tr>
        </thead>
        <tbody>
          {ledgerLines.map((line, index) => (
            <tr key={index} className="border-b border-gray-300">
              <td className="py-1 pr-4">{line.date}</td>
              <td className="py-1 pr-4">{line.description}</td>
              <td className="py-1 pr-4 text-right font-mono">
                {line.amountCents < 0 ? "−" : ""}
                {money(Math.abs(line.amountCents))}
              </td>
              <td className="py-1 text-right font-mono">
                {money(line.runningBalanceCents)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-right text-base font-semibold">
        Final balance: {money(balance.balanceCents)}
        {balance.fullyPaid ? " — Paid" : ""}
      </p>
      <p className="text-muted-foreground mt-10 text-xs">
        Printed {new Date().toLocaleDateString()} · ServiceFlow payroll
        statement · confirmed payments and adjustments only
      </p>
    </div>
  );

  const combinedStatementDialog = showCombinedStatement ? (
    <CombinedStatementDialog
      restaurantSlug={restaurantSlug}
      target={{ scope: "single", neonUserId: period.neonUserId }}
      year={Number(period.periodMonth.slice(0, 4))}
      month={Number(period.periodMonth.slice(5, 7))}
      timeZone={timeZone}
      onClose={() => setShowCombinedStatement(false)}
      expectedContext={expectedContext}
    />
  ) : null;

  const unlockDialog = showUnlockDialog ? (
    <UnlockLedgerDialog
      restaurantSlug={restaurantSlug}
      periodId={period.id}
      onClose={() => setShowUnlockDialog(false)}
      onUnlocked={refresh}
      expectedContext={expectedContext}
    />
  ) : null;

  const unconfirmDialog =
    unconfirmingPaymentId !== null ? (
      <UnconfirmPaymentDialog
        restaurantSlug={restaurantSlug}
        paymentId={unconfirmingPaymentId}
        onClose={() => setUnconfirmingPaymentId(null)}
        onUnconfirmed={refresh}
        expectedContext={expectedContext}
      />
    ) : null;

  if (onClose) {
    return (
      <LedgerDialog
        onClose={onClose}
        ariaLabel={`${monthLabel(period.periodMonth)} Ledger`}
      >
        {cardHeader}
        {cardContent}
        {printArea}
        {combinedStatementDialog}
        {unlockDialog}
        {unconfirmDialog}
      </LedgerDialog>
    );
  }

  return (
    <Card>
      {cardHeader}
      {cardContent}
      {printArea}
      {combinedStatementDialog}
      {unlockDialog}
    </Card>
  );
}

/**
 * Explicit, mandatory-reason confirmation before unlocking a locked
 * payroll period -- unlocking allows further modification of an
 * otherwise-finalized period, so this is deliberately not a single
 * click. Stacks above `LedgerDialog` (a higher `z-index`) since it can
 * be opened from inside that modal. Reuses the exact fixed-overlay +
 * `Card` pattern every other dialog in this file already does, sized
 * smaller (`max-w-md`) to read as a focused confirmation rather than a
 * full panel.
 */
function UnlockLedgerDialog({
  restaurantSlug,
  periodId,
  onClose,
  onUnlocked,
  expectedContext,
}: {
  restaurantSlug: string;
  periodId: number;
  onClose: () => void;
  onUnlocked: () => void;
  expectedContext?: unknown;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function confirm() {
    setError("");
    if (reason.trim().length < 3) {
      setError("Enter a brief reason (at least 3 characters).");
      return;
    }
    setPending(true);
    try {
      const result = await unlockPayrollPeriodAction({
        restaurantSlug,
        periodId,
        reason: reason.trim(),
        expectedContext,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onUnlocked();
      onClose();
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-xs sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <Card
        role="dialog"
        aria-modal="true"
        aria-label="Unlock Payroll Ledger"
        className="border-border bg-card w-full max-w-md shadow-2xl"
      >
        <CardHeader>
          <h2 className="text-lg font-semibold">Unlock Payroll Ledger?</h2>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-muted-foreground text-sm">
            Unlocking will allow payroll modifications for this period.
          </p>
          <div className="space-y-1">
            <Label htmlFor="unlock-reason">Reason</Label>
            <textarea
              id="unlock-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={2}
              className="border-input bg-background focus-visible:border-primary/60 focus-visible:ring-ring/40 w-full rounded-xl border px-3 py-2 text-sm outline-none focus-visible:ring-2"
              placeholder="Why does this period need to be unlocked?"
              autoFocus
            />
          </div>
          {error ? (
            <p className="text-destructive text-sm" aria-live="polite">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              className="border-destructive/40 text-destructive hover:bg-destructive/10"
              onClick={confirm}
              disabled={pending}
            >
              {pending ? "Unlocking…" : "Unlock Ledger"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Explicit, mandatory-reason confirmation before unconfirming a
 * confirmed payment -- mirrors `UnlockLedgerDialog`'s shape exactly
 * (same danger styling, same reason-gated submit), but targets
 * `unconfirmPaymentAction`, which is backed by a dedicated
 * `SECURITY DEFINER` RPC rather than a plain data-layer update -- see
 * that action's own doc comment for why. Rendered once at
 * `PeriodLedgerPanel`'s level (not owned by any one `PaymentRow`) so
 * it isn't nested inside a `<tr>`.
 */
function UnconfirmPaymentDialog({
  restaurantSlug,
  paymentId,
  onClose,
  onUnconfirmed,
  expectedContext,
}: {
  restaurantSlug: string;
  paymentId: number;
  onClose: () => void;
  onUnconfirmed: () => void;
  expectedContext?: unknown;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function confirm() {
    setError("");
    if (reason.trim().length < 3) {
      setError("Enter a brief reason (at least 3 characters).");
      return;
    }
    setPending(true);
    try {
      const result = await unconfirmPaymentAction({
        restaurantSlug,
        paymentId,
        reason: reason.trim(),
        expectedContext,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onUnconfirmed();
      onClose();
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-xs sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <Card
        role="dialog"
        aria-modal="true"
        aria-label="Unconfirm Payment"
        className="border-border bg-card w-full max-w-md shadow-2xl"
      >
        <CardHeader>
          <h2 className="text-lg font-semibold">Unconfirm this payment?</h2>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-muted-foreground text-sm">
            This will allow the payment to be edited again and may change the
            payroll balance.
          </p>
          <div className="space-y-1">
            <Label htmlFor="unconfirm-reason">Reason</Label>
            <textarea
              id="unconfirm-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={2}
              className="border-input bg-background focus-visible:border-primary/60 focus-visible:ring-ring/40 w-full rounded-xl border px-3 py-2 text-sm outline-none focus-visible:ring-2"
              placeholder="Why does this payment need to be unconfirmed?"
              autoFocus
            />
          </div>
          {error ? (
            <p className="text-destructive text-sm" aria-live="polite">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              className="border-destructive/40 text-destructive hover:bg-destructive/10"
              onClick={confirm}
              disabled={pending}
            >
              {pending ? "Unconfirming…" : "Unconfirm"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function LedgerTimeline(props: {
  grossCents: number;
  generatedAt: string;
  payments: PayrollPayment[];
  adjustments: PayrollAdjustment[];
  balanceCents: number;
}) {
  const { rows, reconciles } = buildLedgerTimeline(props);
  return (
    <div data-testid="ledger-timeline">
      <h3 className="mb-2 text-sm font-semibold">Ledger</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-left text-sm">
          <caption className="sr-only">
            Chronological ledger with running balance
          </caption>
          <thead>
            <tr className="text-muted-foreground border-border border-b text-xs uppercase">
              <th className="py-1.5 pr-3 font-medium">Date</th>
              <th className="py-1.5 pr-3 font-medium">Entry</th>
              <th className="py-1.5 pr-3 text-right font-medium">Amount</th>
              <th className="py-1.5 text-right font-medium">Running balance</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {rows.map((r) => (
              <tr
                key={r.key}
                className={
                  r.kind === "draft_payment" ? "text-muted-foreground" : ""
                }
              >
                <td className="py-1.5 pr-3">{formatPaymentDate(r.date)}</td>
                <td className="py-1.5 pr-3">{r.label}</td>
                <td className="py-1.5 pr-3 text-right font-mono">
                  {r.kind === "generated"
                    ? money(r.amountCents)
                    : r.kind === "draft_payment"
                      ? money(r.amountCents)
                      : `${r.effectCents < 0 ? "−" : "+"}${money(Math.abs(r.effectCents))}`}
                </td>
                <td className="py-1.5 text-right font-mono">
                  {reconciles ? money(r.runningCents) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-muted-foreground mt-1.5 text-xs">
        Balance = generated − confirmed payments − adjustments. Draft payments
        are shown for reference and do not reduce the balance.
      </p>
    </div>
  );
}

function BalanceTile({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  return (
    <Card>
      <CardContent className="space-y-1 pt-4">
        <p className="text-muted-foreground text-xs font-medium uppercase">
          {label}
        </p>
        <p
          className={
            emphasize
              ? "font-mono text-2xl font-bold"
              : "font-mono text-lg font-semibold"
          }
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}

function PaymentRow({
  restaurantSlug,
  payment,
  readOnly,
  onChanged,
  onUnconfirmClick,
  expectedContext,
}: {
  restaurantSlug: string;
  payment: PayrollPayment;
  readOnly: boolean;
  onChanged: () => void;
  /** Bug fix: opens UnconfirmPaymentDialog, rendered once at
   * PeriodLedgerPanel's own level -- see that component's own comment
   * for why this can't be a modal owned by the row itself. */
  onUnconfirmClick: () => void;
  expectedContext?: unknown;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"confirm" | "delete" | "save" | null>(
    null,
  );
  // Bug fix: inline edit for a draft payment's amount/date/comment --
  // editDraftPaymentAction already existed and already worked for any
  // draft payment (not only one freshly un-confirmed from "confirmed"),
  // it just had no UI trigger anywhere before this.
  const [isEditing, setIsEditing] = useState(false);
  const [editAmount, setEditAmount] = useState(() =>
    centsToInputValue(payment.amountCents),
  );
  const [editDate, setEditDate] = useState(payment.paymentDate);
  const [editComment, setEditComment] = useState(payment.comment ?? "");

  async function confirm() {
    setError("");
    setPending("confirm");
    try {
      const result = await confirmPaymentAction({
        restaurantSlug,
        paymentId: payment.id,
        expectedContext,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onChanged();
    } finally {
      setPending(null);
    }
  }

  async function remove() {
    setError("");
    setPending("delete");
    try {
      const result = await deleteDraftPaymentAction({
        restaurantSlug,
        paymentId: payment.id,
        expectedContext,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onChanged();
    } finally {
      setPending(null);
    }
  }

  function startEditing() {
    setError("");
    setEditAmount(centsToInputValue(payment.amountCents));
    setEditDate(payment.paymentDate);
    setEditComment(payment.comment ?? "");
    setIsEditing(true);
  }

  async function save() {
    setError("");
    if (!editDate) {
      setError("Choose the date the payment was made.");
      return;
    }
    let amountCents: number;
    try {
      amountCents = dollarsToCents(editAmount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enter a valid amount.");
      return;
    }
    if (amountCents <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    setPending("save");
    try {
      const result = await editDraftPaymentAction({
        restaurantSlug,
        paymentId: payment.id,
        amountCents,
        paymentDate: editDate,
        comment: editComment.trim() || null,
        expectedContext,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIsEditing(false);
      onChanged();
    } finally {
      setPending(null);
    }
  }

  if (!readOnly && isEditing) {
    return (
      <tr>
        <td className="py-1.5 pr-3">
          <Input
            type="date"
            value={editDate}
            onChange={(event) => setEditDate(event.target.value)}
            className="h-8 w-36 text-xs"
            aria-label="Payment date"
          />
        </td>
        <td className="py-1.5 pr-3">
          <Input
            type="text"
            inputMode="decimal"
            value={editAmount}
            onChange={(event) => setEditAmount(event.target.value)}
            className="h-8 w-24 font-mono text-xs"
            aria-label="Amount"
          />
        </td>
        <td className="py-1.5 pr-3">
          <Badge tone="warning">Draft</Badge>
        </td>
        <td className="py-1.5 pr-3">
          <Input
            type="text"
            value={editComment}
            onChange={(event) => setEditComment(event.target.value)}
            className="h-8 w-full text-xs"
            placeholder="Comment"
            aria-label="Comment"
          />
        </td>
        <td className="py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={save}
              disabled={pending !== null}
            >
              {pending === "save" ? "Saving…" : "Save"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setIsEditing(false);
                setError("");
              }}
              disabled={pending !== null}
            >
              Cancel
            </Button>
          </div>
          {error ? (
            <p className="text-destructive mt-1 text-xs" aria-live="polite">
              {error}
            </p>
          ) : null}
        </td>
      </tr>
    );
  }

  return (
    <tr>
      <td className="py-1.5 pr-3">{formatPaymentDate(payment.paymentDate)}</td>
      <td className="py-1.5 pr-3 font-mono">{money(payment.amountCents)}</td>
      <td className="py-1.5 pr-3">
        <Badge tone={payment.status === "confirmed" ? "accent" : "warning"}>
          {payment.status === "confirmed" ? "Confirmed" : "Draft"}
        </Badge>
      </td>
      <td className="py-1.5 pr-3">{payment.comment ?? "—"}</td>
      {readOnly ? null : (
        <td className="py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {payment.status === "draft" ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={confirm}
                  disabled={pending !== null}
                >
                  {pending === "confirm" ? "Confirming…" : "Confirm"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={startEditing}
                  disabled={pending !== null}
                >
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={remove}
                  disabled={pending !== null}
                >
                  {pending === "delete" ? "Deleting…" : "Delete"}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:bg-destructive/10"
                onClick={onUnconfirmClick}
              >
                Unconfirm
              </Button>
            )}
          </div>
          {error ? (
            <p className="text-destructive mt-1 text-xs" aria-live="polite">
              {error}
            </p>
          ) : null}
        </td>
      )}
    </tr>
  );
}

function RecordPaymentForm({
  restaurantSlug,
  periodId,
  onRecorded,
  expectedContext,
}: {
  restaurantSlug: string;
  periodId: number;
  onRecorded: () => void;
  expectedContext?: unknown;
}) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  // One key per attempt: a repeated submit of the same form cannot record twice.
  const [attemptKey, setAttemptKey] = useState(() => crypto.randomUUID());

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!date) {
      setError("Choose the date the payment was made.");
      return;
    }
    let amountCents: number;
    try {
      amountCents = dollarsToCents(amount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enter a valid amount.");
      return;
    }
    if (amountCents <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    setPending(true);
    try {
      const result = await recordPaymentAction({
        restaurantSlug,
        periodId,
        amountCents,
        paymentDate: date,
        comment: comment.trim() || null,
        idempotencyKey: attemptKey,
        expectedContext,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAttemptKey(crypto.randomUUID());
      setAmount("");
      setDate("");
      setComment("");
      onRecorded();
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h3 className="text-sm font-semibold">Record a payment</h3>
      </CardHeader>
      <CardContent className="pt-0">
        <form onSubmit={submit} className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <div className="space-y-1">
              <Label htmlFor="payment-amount">Amount ($)</Label>
              <Input
                id="payment-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="400.00"
                className="w-28"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="payment-date">Date paid</Label>
              <Input
                id="payment-date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="w-40"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="payment-comment">Comment (optional)</Label>
            <Input
              id="payment-comment"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="e.g. cash advance"
            />
          </div>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Recording…" : "Record payment"}
          </Button>
          {error ? (
            <p className="text-destructive text-sm" aria-live="polite">
              {error}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

function RecordAdjustmentForm({
  restaurantSlug,
  periodId,
  onRecorded,
  expectedContext,
}: {
  restaurantSlug: string;
  periodId: number;
  onRecorded: () => void;
  expectedContext?: unknown;
}) {
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<"reduce" | "increase">("reduce");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  // One key per attempt: a repeated submit of the same form cannot record twice.
  const [attemptKey, setAttemptKey] = useState(() => crypto.randomUUID());

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (reason.trim().length < 3) {
      setError("Enter a reason (at least 3 characters).");
      return;
    }
    let magnitudeCents: number;
    try {
      magnitudeCents = dollarsToCents(amount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enter a valid amount.");
      return;
    }
    if (magnitudeCents === 0) {
      setError("An adjustment must be a nonzero amount.");
      return;
    }
    // "Reduce what's owed" (a correction that lowers balance further, same
    // direction as a payment) is a POSITIVE delta in the formula
    // (balance = gross - payments - adjustments); "increase what's owed"
    // (e.g. undoing an overpayment credit) is negative. This mirrors the
    // spec's worked example directly: a confirmed $400 that should have
    // been $40 needs balance to go UP by $360 relative to what the $400
    // payment alone implies -- i.e. a NEGATIVE $360 adjustment, since the
    // payment already reduced balance by $400 and this adjustment must
    // claw back $360 of that reduction.
    const deltaCents =
      direction === "reduce" ? magnitudeCents : -magnitudeCents;
    setPending(true);
    try {
      const result = await recordAdjustmentAction({
        restaurantSlug,
        periodId,
        deltaCents,
        reason: reason.trim(),
        idempotencyKey: attemptKey,
        expectedContext,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAttemptKey(crypto.randomUUID());
      setAmount("");
      setReason("");
      onRecorded();
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h3 className="text-sm font-semibold">Record an adjustment</h3>
        <p className="text-muted-foreground text-xs">
          Corrects a wrong confirmed payment or generated total without editing
          history -- adds a new, visible, reasoned entry instead.
        </p>
      </CardHeader>
      <CardContent className="pt-0">
        <form onSubmit={submit} className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <div className="space-y-1">
              <Label htmlFor="adjustment-amount">Amount ($)</Label>
              <Input
                id="adjustment-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="360.00"
                className="w-28"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="adjustment-direction">Effect</Label>
              <Select
                id="adjustment-direction"
                value={direction}
                onChange={(event) =>
                  setDirection(event.target.value as "reduce" | "increase")
                }
                className="w-56"
              >
                <option value="reduce">Reduce balance further</option>
                <option value="increase">Increase balance owed</option>
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="adjustment-reason">Reason</Label>
            <Input
              id="adjustment-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. confirmed $400 payment should have been $40"
            />
          </div>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Recording…" : "Record adjustment"}
          </Button>
          {error ? (
            <p className="text-destructive text-sm" aria-live="polite">
              {error}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
