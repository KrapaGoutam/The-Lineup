"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  getNativeAttendanceReportAction,
  listLocationEmployeesAction,
  type AttendanceSourceView,
  type NativeReportView,
} from "@/features/attendance/actions/native-report-actions";
import { AttendanceBulkEntryDialog } from "@/features/attendance/components/attendance-bulk-entry-dialog";
import { AttendanceCorrectionDialog } from "@/features/attendance/components/attendance-correction-dialog";
import { AttendanceManualEntryDialog } from "@/features/attendance/components/attendance-manual-entry-dialog";
import { AttendanceMonthNav } from "@/features/attendance/components/attendance-month-nav";
import {
  AttendanceCalendar,
  AttendanceOverview,
  EmployeeGroups,
} from "@/features/attendance/components/attendance-workspace-views";
import {
  filterByStatus,
  STATUS_FILTER_LABELS,
  type StatusFilter,
} from "@/features/attendance/domain/attendance-workspace";
import { PayrollReadinessPanel } from "@/features/attendance/components/payroll-readiness-panel";
import { UnifiedAttendancePrintDialog } from "@/features/attendance/components/unified-attendance-print-dialog";
import {
  formatWorkedDuration,
  formatWorkedHours,
} from "@/features/attendance/domain/attendance-session";
import { resolvePeriodRange } from "@/features/attendance/domain/attendance-report";
import {
  classifySessionState,
  crossesLocalMidnight,
  describePayable,
  formatLocalTime,
  NATIVE_REPORT_SOURCE_LABEL,
  openElapsedSeconds,
  timeZoneAbbreviation,
  type NativeReportRow,
} from "@/features/attendance/domain/native-report";
import { normalizeNativeAttendanceToUnified } from "@/features/attendance/domain/unified-attendance-report";
import { resolveReportBrand } from "@/components/print/report-branding";
import { buildReportingHref } from "@/features/reporting/domain/report-links";
import { getWeekDates } from "@/features/schedules/domain/shift-planning";
import {
  classifyReportPeriod,
  formatReportPeriodLabel,
} from "@/lib/report-period";
import { zonedWallTimeFromInstant } from "@/lib/timezone";

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function prettyDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(`${date}T00:00:00Z`));
}

/**
 * V2-006.005. Native (TheLineup Internal) attendance for ONE location. Every time is shown in
 * the location's own zone, every row carries its provenance, and no figure is presented as
 * more certain than the data behind it: payable time reads "Pending break classification"
 * until every break has been explicitly decided.
 */
export function NativeAttendanceReport({
  restaurantSlug,
  source,
}: {
  restaurantSlug: string;
  source: AttendanceSourceView;
}) {
  const timeZone = source.timeZone;
  const today = zonedWallTimeFromInstant(new Date(), timeZone).date;
  const thisWeek = getWeekDates(today);

  const [maxYear, maxMonth] = useMemo(() => {
    const [y, m] = today.split("-").map(Number);
    return [y, m];
  }, [today]);

  const [navYear, setNavYear] = useState(maxYear);
  const [navMonth, setNavMonth] = useState(maxMonth);

  const [start, setStart] = useState(thisWeek[0]);
  const [end, setEnd] = useState(thisWeek[6]);
  const [profileId, setProfileId] = useState<string>("");
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [view, setView] = useState<NativeReportView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Refreshed with every load so elapsed-open-time display is never computed during render.
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [employees, setEmployees] = useState<Array<[string, string]>>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [showBulkEntry, setShowBulkEntry] = useState(false);
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [tab, setTab] = useState<"overview" | "records" | "calendar">(
    "overview",
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const rangeValid = start !== "" && end !== "" && start <= end;

  useEffect(() => {
    if (!source.canManage) return;
    if (typeof listLocationEmployeesAction !== "function") return;
    let cancelled = false;
    async function loadStaff() {
      const res = await listLocationEmployeesAction({
        restaurantSlug,
        expectedLocationId: source.locationId,
      });
      if (!cancelled && res.ok) {
        setEmployees((known) => {
          const map = new Map(known);
          for (const emp of res.data) {
            map.set(emp.profileId, emp.displayName);
          }
          return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
        });
      }
    }
    void loadStaff();
    return () => {
      cancelled = true;
    };
  }, [restaurantSlug, source.locationId, source.canManage]);

  useEffect(() => {
    if (!rangeValid) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      const result = await getNativeAttendanceReportAction({
        restaurantSlug,
        startDate: start,
        endDate: end,
        profileId: !isMultiSelect ? profileId || null : null,
        profileIds: isMultiSelect
          ? selectedProfileIds.length > 0
            ? selectedProfileIds
            : null
          : null,
        // R1: the server refuses if the persisted location is no longer the one shown here.
        expectedLocationId: source.locationId,
      });
      if (cancelled) return;
      setLoading(false);
      setNowMs(Date.now());
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setView(result.data);
      setEmployees((known) => {
        const map = new Map(known);
        for (const r of result.data.rows) map.set(r.profileId, r.employeeName);
        return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
      });
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    restaurantSlug,
    source.locationId,
    start,
    end,
    profileId,
    isMultiSelect,
    selectedProfileIds,
    reloadKey,
    rangeValid,
  ]);

  const selected = useMemo(
    () => view?.rows.find((r) => r.sessionId === selectedId) ?? null,
    [view, selectedId],
  );

  const employeeNames = useMemo(() => new Map(employees), [employees]);

  const rows = useMemo(() => view?.rows ?? [], [view?.rows]);
  const totals = view?.totals;
  const shown = useMemo(
    () => filterByStatus(rows, statusFilter),
    [rows, statusFilter],
  );
  const longOpen = rows.filter(
    (r) => classifySessionState(r, today) === "open_across_midnight",
  );

  const brand = useMemo(
    () =>
      resolveReportBrand({
        organizationName: source.organizationName,
        organizationSlug: source.organizationSlug,
        locationName: source.locationName,
        locationAddress: source.locationAddress,
      }),
    [
      source.organizationName,
      source.organizationSlug,
      source.locationName,
      source.locationAddress,
    ],
  );

  const periodLabel = useMemo(
    () => formatReportPeriodLabel(start, end),
    [start, end],
  );
  const periodKind = useMemo(
    () => classifyReportPeriod(start, end),
    [start, end],
  );

  const unifiedReport = useMemo(() => {
    return normalizeNativeAttendanceToUnified(rows, {
      organization: brand.organizationName,
      branch: brand.branchName || source.locationName,
      reportingPeriod: periodLabel,
      reportingPeriodKind: periodKind,
      timeZone: source.timeZone,
      truncated: view?.truncated === true,
    });
  }, [
    rows,
    view?.truncated,
    brand.organizationName,
    brand.branchName,
    source.locationName,
    periodLabel,
    periodKind,
    source.timeZone,
  ]);

  // Pre-fills the Reporting Center with what is on screen. A link carries no authority: the
  // Reporting Center re-verifies everything server-side.
  const reportingHref = buildReportingHref({
    view: "attendance",
    organizationIds: source.organizationId
      ? [source.organizationId]
      : undefined,
    locationIds: [source.locationId],
    employeeKeys: (isMultiSelect
      ? selectedProfileIds
      : profileId
        ? [profileId]
        : []
    ).map((id) => `profile:${id}`),
    startDate: start,
    endDate: end,
  });

  function applyRange(a: string, b: string) {
    setStart(a);
    setEnd(b);
  }

  function renderRecordRows(list: readonly NativeReportRow[]) {
    return (
      <>
        <div className="relative hidden overflow-x-auto md:block">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <caption className="sr-only">
              Attendance for {source.locationName}, {NATIVE_REPORT_SOURCE_LABEL}
            </caption>
            <thead className="text-muted-foreground text-xs">
              <tr>
                <th scope="col" className="py-2 pr-3">
                  Employee
                </th>
                <th scope="col" className="py-2 pr-3">
                  Date
                </th>
                <th scope="col" className="py-2 pr-3">
                  In
                </th>
                <th scope="col" className="py-2 pr-3">
                  Out
                </th>
                <th scope="col" className="py-2 pr-3">
                  Breaks
                </th>
                <th scope="col" className="py-2 pr-3">
                  Gross
                </th>
                <th scope="col" className="py-2 pr-3">
                  Payable
                </th>
                <th scope="col" className="py-2 pr-3">
                  Status
                </th>
                <th scope="col" className="py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr
                  key={r.sessionId}
                  className="border-border border-t align-top"
                >
                  <td className="py-3 pr-3 font-medium">{r.employeeName}</td>
                  <td className="py-3 pr-3">{prettyDate(r.serviceDate)}</td>
                  <td className="py-3 pr-3">
                    {formatLocalTime(r.clockInAt, timeZone)}{" "}
                    <span className="text-muted-foreground text-xs">
                      {timeZoneAbbreviation(r.clockInAt, timeZone)}
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    <OutCell r={r} timeZone={timeZone} />
                  </td>
                  <td className="py-3 pr-3">
                    <BreakCell r={r} />
                  </td>
                  <td className="py-3 pr-3">
                    {r.grossElapsedSeconds === null
                      ? "—"
                      : formatWorkedDuration(r.grossElapsedSeconds)}
                  </td>
                  <td className="py-3 pr-3">
                    <PayableCell r={r} />
                  </td>
                  <td className="py-3 pr-3">
                    <StatusBadges r={r} today={today} nowMs={nowMs} />
                  </td>
                  <td className="py-3 text-right">
                    <RowAction r={r} source={source} onOpen={setSelectedId} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ul className="flex flex-col gap-3 md:hidden">
          {list.map((r) => (
            <li key={r.sessionId}>
              <Card>
                <CardContent className="flex flex-col gap-2 pt-5 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{r.employeeName}</p>
                      <p className="text-muted-foreground text-xs">
                        {prettyDate(r.serviceDate)}
                      </p>
                    </div>
                    <StatusBadges r={r} today={today} nowMs={nowMs} />
                  </div>
                  <p>
                    {formatLocalTime(r.clockInAt, timeZone)} →{" "}
                    <OutCell r={r} timeZone={timeZone} inline />{" "}
                    <span className="text-muted-foreground text-xs">
                      {timeZoneAbbreviation(r.clockInAt, timeZone)}
                    </span>
                  </p>
                  <p className="text-muted-foreground">
                    Gross{" "}
                    {r.grossElapsedSeconds === null
                      ? "—"
                      : formatWorkedDuration(r.grossElapsedSeconds)}{" "}
                    · Breaks <BreakCell r={r} inline />
                  </p>
                  <p>
                    Payable: <PayableCell r={r} />
                  </p>
                  <div>
                    <RowAction r={r} source={source} onOpen={setSelectedId} />
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* The workspace is screen-only; only the open print dialog's statements may print. */}
      <div className="flex flex-col gap-4 print:hidden">
        <Card>
          <CardContent className="flex flex-col gap-4 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <AttendanceMonthNav
                  year={navYear}
                  month={navMonth}
                  maxYear={maxYear}
                  maxMonth={maxMonth}
                  onChange={({ year, month }) => {
                    setNavYear(year);
                    setNavMonth(month);
                    const { start: mStart, end: mEnd } = resolvePeriodRange(
                      { type: "month", year, month },
                      today,
                    );
                    applyRange(mStart, mEnd);
                  }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setNavYear(maxYear);
                    setNavMonth(maxMonth);
                    const { start: mStart, end: mEnd } = resolvePeriodRange(
                      { type: "this-month" },
                      today,
                    );
                    applyRange(mStart, mEnd);
                  }}
                >
                  This month
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const prevMonth = maxMonth === 1 ? 12 : maxMonth - 1;
                    const prevYear = maxMonth === 1 ? maxYear - 1 : maxYear;
                    setNavYear(prevYear);
                    setNavMonth(prevMonth);
                    const { start: mStart, end: mEnd } = resolvePeriodRange(
                      { type: "previous-month" },
                      today,
                    );
                    applyRange(mStart, mEnd);
                  }}
                >
                  Last month
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyRange(thisWeek[0], thisWeek[6])}
                >
                  This week
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    applyRange(
                      shiftDate(thisWeek[0], -7),
                      shiftDate(thisWeek[6], -7),
                    )
                  }
                >
                  Last week
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyRange(today, today)}
                >
                  Today
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nat-start">From</Label>
                <Input
                  id="nat-start"
                  type="date"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nat-end">To</Label>
                <Input
                  id="nat-end"
                  type="date"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </div>
              {source.canManage ? (
                <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="nat-emp">
                      {isMultiSelect ? "Filter Multiple Employees" : "Employee"}
                    </Label>
                    <button
                      type="button"
                      className="text-primary text-xs hover:underline"
                      onClick={() => {
                        if (!isMultiSelect) {
                          setIsMultiSelect(true);
                          setSelectedProfileIds(profileId ? [profileId] : []);
                        } else {
                          setIsMultiSelect(false);
                          setSelectedProfileIds([]);
                        }
                      }}
                    >
                      {isMultiSelect
                        ? "Single employee mode"
                        : "Select multiple..."}
                    </button>
                  </div>
                  {!isMultiSelect ? (
                    <Select
                      id="nat-emp"
                      value={profileId}
                      onChange={(e) => setProfileId(e.target.value)}
                    >
                      <option value="">All employees</option>
                      {employees.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <div className="border-border bg-card flex flex-col gap-2 rounded-lg border p-2 text-xs">
                      <div className="text-muted-foreground flex items-center justify-between">
                        <span>
                          {selectedProfileIds.length === 0
                            ? "No one selected — showing ALL employees"
                            : `${selectedProfileIds.length} employee${selectedProfileIds.length === 1 ? "" : "s"} selected`}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            className="text-primary hover:underline"
                            onClick={() =>
                              setSelectedProfileIds(employees.map(([id]) => id))
                            }
                          >
                            Select all
                          </button>
                          <span>·</span>
                          <button
                            type="button"
                            className="text-primary hover:underline"
                            onClick={() => setSelectedProfileIds([])}
                          >
                            Clear (show all)
                          </button>
                        </div>
                      </div>
                      <div className="flex max-h-36 flex-col gap-1 overflow-y-auto">
                        {employees.map(([id, name]) => {
                          const isChecked = selectedProfileIds.includes(id);
                          return (
                            <label
                              key={id}
                              className="hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded px-1.5 py-1"
                            >
                              <input
                                type="checkbox"
                                className="border-muted-foreground/40 size-3.5 rounded"
                                checked={isChecked}
                                onChange={() => {
                                  setSelectedProfileIds((prev) =>
                                    isChecked
                                      ? prev.filter((p) => p !== id)
                                      : [...prev, id],
                                  );
                                }}
                              />
                              <span className="truncate">{name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nat-status">Status</Label>
                <Select
                  id="nat-status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as StatusFilter)
                  }
                >
                  {(Object.keys(STATUS_FILTER_LABELS) as StatusFilter[]).map(
                    (k) => (
                      <option key={k} value={k}>
                        {STATUS_FILTER_LABELS[k]}
                      </option>
                    ),
                  )}
                </Select>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setStatusFilter("all");
                  setProfileId("");
                  setSelectedProfileIds([]);
                  setIsMultiSelect(false);
                  const { start: mStart, end: mEnd } = resolvePeriodRange(
                    { type: "this-month" },
                    today,
                  );
                  applyRange(mStart, mEnd);
                  setNavYear(maxYear);
                  setNavMonth(maxMonth);
                }}
              >
                Reset filters
              </Button>
              <p className="text-muted-foreground text-xs" aria-live="polite">
                Showing {periodLabel} · {source.locationName} ·{" "}
                {isMultiSelect
                  ? selectedProfileIds.length === 0
                    ? "all employees"
                    : `${selectedProfileIds.length} employees`
                  : profileId
                    ? (employeeNames.get(profileId) ?? "1 employee")
                    : source.canManage
                      ? "all employees"
                      : "me"}
                {statusFilter === "all"
                  ? ""
                  : ` · ${STATUS_FILTER_LABELS[statusFilter]}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowPrintDialog(true)}
                  disabled={rows.length === 0}
                  aria-label="Print attendance statements"
                >
                  <Printer className="mr-1.5 size-4" aria-hidden="true" />
                  Print Statements
                </Button>
                <Link
                  href={reportingHref}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Open in Reporting Center
                </Link>
              </div>
              {source.canManage ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowBulkEntry(true)}
                    aria-label="Bulk attendance entry"
                  >
                    Bulk Entry
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowManualEntry(true)}
                    aria-label="Record manual shift entry"
                  >
                    + Add Shift
                  </Button>
                </div>
              ) : null}
            </div>
            {!rangeValid ? (
              <p role="alert" className="text-destructive text-sm">
                Choose a start date that is on or before the end date.
              </p>
            ) : null}
          </CardContent>
        </Card>

        {error ? (
          <Card>
            <CardContent className="flex flex-col gap-3 pt-5">
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setReloadKey((k) => k + 1)}
                >
                  Try again
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        <div
          role="tablist"
          aria-label="Attendance views"
          className="flex scroll-my-28 gap-1"
        >
          {(
            [
              ["overview", "Overview"],
              ["records", "Records"],
              ["calendar", "Calendar"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
                tab === id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "overview" && view && !error ? (
          <AttendanceOverview
            rows={shown}
            today={today}
            truncated={view.truncated === true}
            periodLabel={periodLabel}
            canManage={source.canManage}
          />
        ) : null}

        {tab === "calendar" && view && !error ? (
          <AttendanceCalendar
            rows={shown}
            today={today}
            truncated={view.truncated === true}
            rangeStart={start}
            rangeEnd={end}
            timeZone={timeZone}
            nowMs={nowMs}
            canManage={source.canManage}
            renderAction={(r) => (
              <RowAction r={r} source={source} onOpen={setSelectedId} />
            )}
          />
        ) : null}

        {tab === "records" && totals ? (
          <section
            aria-label="Totals"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <Stat
              label="Shifts"
              value={`${totals.closedSessionCount} closed`}
              note={[
                totals.openSessionCount
                  ? `${totals.openSessionCount} open`
                  : null,
                totals.voidedSessionCount
                  ? `${totals.voidedSessionCount} voided`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            />
            <Stat
              label="Gross hours (closed shifts)"
              value={formatWorkedHours(totals.grossSeconds)}
              note="Before any break adjustment"
            />
            <Stat
              label="Break time"
              value={formatWorkedDuration(totals.breakSeconds)}
              note={
                totals.unclassifiedBreakSeconds > 0
                  ? `${formatWorkedDuration(totals.unclassifiedBreakSeconds)} not yet decided paid/unpaid`
                  : "All breaks decided"
              }
              tone={totals.unclassifiedBreakSeconds > 0 ? "warning" : undefined}
            />
            <Stat
              label="Payable hours (confirmed only)"
              value={formatWorkedHours(totals.resolvedNetPayableSeconds)}
              note={
                totals.unresolvedSessionCount > 0
                  ? `Excludes ${totals.unresolvedSessionCount} shift${totals.unresolvedSessionCount === 1 ? "" : "s"} awaiting break classification`
                  : "All closed shifts confirmed"
              }
              tone={totals.unresolvedSessionCount > 0 ? "warning" : undefined}
            />
          </section>
        ) : null}

        {tab === "records" && source.canManage && rangeValid ? (
          <PayrollReadinessPanel
            restaurantSlug={restaurantSlug}
            locationId={source.locationId}
            start={start}
            end={end}
            reloadKey={reloadKey}
            names={employeeNames}
          />
        ) : null}

        {longOpen.length > 0 ? (
          <div
            role="status"
            className="border-warn/30 bg-warn/10 text-warn rounded-xl border p-3 text-sm"
          >
            {longOpen.length} shift{longOpen.length === 1 ? " is" : "s are"}{" "}
            still open from an earlier day. Nothing was closed automatically
            {source.canManage
              ? " — open the record to add the missing clock-out."
              : "."}
          </div>
        ) : null}
        {view?.truncated ? (
          <div
            role="status"
            className="border-warn/30 bg-warn/10 text-warn rounded-xl border p-3 text-sm"
          >
            Showing the most recent records only: this range has more shifts
            than can be loaded at once. Totals cover only the rows shown, and
            statements cannot be printed until you narrow the dates or pick
            specific employees.
          </div>
        ) : null}

        {loading && !view ? (
          <p role="status" className="text-muted-foreground text-sm">
            Loading attendance…
          </p>
        ) : null}

        {view && shown.length === 0 && !loading && tab !== "calendar" ? (
          <Card>
            <CardContent className="pt-5">
              <p className="text-sm font-semibold">No attendance recorded</p>
              <p className="text-muted-foreground text-sm">
                {periodLabel} at {source.locationName}. Clock-ins made in The
                Lineup appear here.
              </p>
            </CardContent>
          </Card>
        ) : null}

        {tab === "records" && shown.length > 0 ? (
          <EmployeeGroups
            rows={shown}
            today={today}
            truncated={view?.truncated === true}
            renderRows={renderRecordRows}
          />
        ) : null}

        <p className="text-muted-foreground text-xs">
          Source: {NATIVE_REPORT_SOURCE_LABEL} · {source.locationName} · times
          in {timeZone}
        </p>
      </div>

      {selected ? (
        <AttendanceCorrectionDialog
          key={selected.sessionId}
          row={selected}
          restaurantSlug={restaurantSlug}
          timeZone={timeZone}
          canManage={source.canManage}
          onClose={() => setSelectedId(null)}
          onCorrected={() => setReloadKey((k) => k + 1)}
        />
      ) : null}

      {showManualEntry ? (
        <AttendanceManualEntryDialog
          restaurantSlug={restaurantSlug}
          locationId={source.locationId}
          locationName={source.locationName}
          timeZone={timeZone}
          onClose={() => setShowManualEntry(false)}
          onCreated={() => setReloadKey((k) => k + 1)}
        />
      ) : null}

      {showBulkEntry ? (
        <AttendanceBulkEntryDialog
          restaurantSlug={restaurantSlug}
          locationId={source.locationId}
          locationName={source.locationName}
          timeZone={timeZone}
          onClose={() => setShowBulkEntry(false)}
          onCreated={() => setReloadKey((k) => k + 1)}
        />
      ) : null}

      {showPrintDialog ? (
        <UnifiedAttendancePrintDialog
          report={unifiedReport}
          brand={brand}
          onClose={() => setShowPrintDialog(false)}
          initialTarget={!isMultiSelect && profileId ? profileId : "all"}
        />
      ) : null}
    </div>
  );
}

function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "warning";
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 pt-5">
        <p className="text-muted-foreground text-xs">{label}</p>
        <p className="text-xl font-semibold">{value}</p>
        {note ? (
          <p
            className={
              tone === "warning"
                ? "text-warn text-xs"
                : "text-muted-foreground text-xs"
            }
          >
            {note}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function OutCell({
  r,
  timeZone,
  inline,
}: {
  r: NativeReportRow;
  timeZone: string;
  inline?: boolean;
}) {
  if (!r.clockOutAt) return <Badge tone="warning">Open</Badge>;
  return (
    <span>
      {formatLocalTime(r.clockOutAt, timeZone)}
      {crossesLocalMidnight(r.clockInAt, r.clockOutAt, timeZone) ? (
        <span className="text-muted-foreground text-xs">
          {inline ? " (+1 day)" : " +1 day"}
        </span>
      ) : null}
    </span>
  );
}

function BreakCell({ r, inline }: { r: NativeReportRow; inline?: boolean }) {
  if (r.breakCount === 0) return <span>None</span>;
  return (
    <span className={inline ? "" : "flex flex-col"}>
      <span>
        {formatWorkedDuration(r.totalBreakSeconds)}
        {r.openBreakCount > 0 ? " (on break)" : ""}
      </span>
      {r.unclassifiedBreakSeconds > 0 || r.openBreakCount > 0 ? (
        <span className="text-warn text-xs">
          {inline ? " · " : ""}pay not decided
        </span>
      ) : null}
    </span>
  );
}

function PayableCell({ r }: { r: NativeReportRow }) {
  if (r.status === "voided")
    return <span className="text-muted-foreground">Voided</span>;
  if (r.status === "active" || r.status === "on_break")
    return <span className="text-muted-foreground">Shift open</span>;
  return (
    <span className={r.netPayableSeconds === null ? "text-warn" : ""}>
      {describePayable(r.netPayableSeconds, formatWorkedDuration)}
    </span>
  );
}

function StatusBadges({
  r,
  today,
  nowMs,
}: {
  r: NativeReportRow;
  today: string;
  nowMs: number;
}) {
  const state = classifySessionState(r, today);
  const open = openElapsedSeconds(r, nowMs);
  return (
    <span className="flex flex-wrap gap-1.5">
      {state === "completed" ? <Badge tone="success">Completed</Badge> : null}
      {state === "voided" ? <Badge tone="danger">Voided</Badge> : null}
      {state === "open" ? (
        <Badge tone="accent">
          {r.status === "on_break" ? "On break" : "Clocked in"}
        </Badge>
      ) : null}
      {state === "open_across_midnight" ? (
        <Badge tone="warning">
          Open since {prettyDate(r.serviceDate)}
          {open !== null ? ` · ${formatWorkedDuration(open)}` : ""}
        </Badge>
      ) : null}
      {r.correctionCount > 0 ? (
        <Badge tone="accent">Corrected ×{r.correctionCount}</Badge>
      ) : null}
    </span>
  );
}

function RowAction({
  r,
  source,
  onOpen,
}: {
  r: NativeReportRow;
  source: AttendanceSourceView;
  onOpen: (id: string) => void;
}) {
  const canCorrect = source.canManage && r.status !== "voided";
  if (!canCorrect && r.correctionCount === 0) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => onOpen(r.sessionId)}
      aria-label={`${canCorrect ? "Correct" : "View history for"} ${r.employeeName}, ${prettyDate(r.serviceDate)}`}
    >
      {canCorrect ? "Correct" : "History"}
    </Button>
  );
}
