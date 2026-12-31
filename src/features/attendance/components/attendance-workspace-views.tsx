"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  buildOverview,
  calendarCells,
  dailySeries,
  dayDetail,
  hourlyTimeline,
  summarizeEmployees,
  workedSecondsOf,
  type EmployeeSummary,
} from "@/features/attendance/domain/attendance-workspace";
import { formatWorkedDuration } from "@/features/attendance/domain/attendance-session";
import {
  formatLocalTime,
  timeZoneAbbreviation,
  type NativeReportRow,
} from "@/features/attendance/domain/native-report";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function prettyDay(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(`${date}T00:00:00Z`));
}

function hours(seconds: number): string {
  return `${(seconds / 3600).toFixed(1)} h`;
}

/** An exact figure, or a dash when the loaded data is incomplete. */
function exact(value: string, truncated: boolean): string {
  return truncated ? "—" : value;
}

function Kpi({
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
    <div className="border-border bg-card rounded-xl border p-3">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      {note ? (
        <p
          className={`text-xs ${tone === "warning" ? "text-warn" : "text-muted-foreground"}`}
        >
          {note}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------- Overview ---------------- */

export function AttendanceOverview({
  rows,
  today,
  truncated,
  periodLabel,
  canManage,
}: {
  rows: readonly NativeReportRow[];
  today: string;
  truncated: boolean;
  periodLabel: string;
  canManage: boolean;
}) {
  const overview = useMemo(() => buildOverview(rows, today), [rows, today]);
  const employees = useMemo(
    () => summarizeEmployees(rows, today),
    [rows, today],
  );
  const series = useMemo(() => dailySeries(rows), [rows]);
  const maxWorked = Math.max(1, ...series.map((d) => d.workedSeconds));
  const maxEmp = Math.max(1, ...employees.map((e) => e.workedSeconds));

  return (
    <div className="flex flex-col gap-4" data-testid="attendance-overview">
      <section
        aria-label={canManage ? "Workforce summary" : "My summary"}
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <Kpi
          label="Worked hours"
          value={exact(hours(overview.workedSeconds), truncated)}
          note="Elapsed minus breaks · closed shifts"
        />
        <Kpi
          label="Employee-days"
          value={exact(String(overview.employeeDays), truncated)}
          note={`${overview.sessions} shifts`}
        />
        <Kpi
          label="Average per worked day"
          value={
            truncated || overview.avgWorkedPerDaySeconds === null
              ? "—"
              : hours(overview.avgWorkedPerDaySeconds)
          }
        />
        <Kpi
          label="Average shift"
          value={
            truncated || overview.avgShiftSeconds === null
              ? "—"
              : hours(overview.avgShiftSeconds)
          }
        />
        <Kpi
          label="Payable (confirmed only)"
          value={exact(hours(overview.payableSeconds), truncated)}
          note={
            overview.unresolvedSessions > 0
              ? `Excludes ${overview.unresolvedSessions} shift${overview.unresolvedSessions === 1 ? "" : "s"} awaiting break classification`
              : "All closed shifts confirmed"
          }
          tone={overview.unresolvedSessions > 0 ? "warning" : undefined}
        />
        <Kpi
          label="Recorded breaks"
          value={exact(formatWorkedDuration(overview.breakSeconds), truncated)}
        />
        <Kpi
          label="Clocked in now"
          value={String(overview.clockedInNow)}
          note={
            overview.missingClockOut > 0
              ? `${overview.missingClockOut} missing clock-out`
              : undefined
          }
          tone={overview.missingClockOut > 0 ? "warning" : undefined}
        />
        <Kpi
          label="Auto-closed · Corrections"
          value={`${overview.autoClosed} · ${overview.corrections}`}
        />
      </section>

      {truncated ? (
        <p role="status" className="text-warn text-sm">
          Hours and day counts are withheld because this range has more shifts
          than can be loaded at once. Narrow the dates or pick employees to see
          exact totals.
        </p>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardContent className="flex flex-col gap-2 pt-5">
            <h3 className="text-sm font-semibold">Worked hours by day</h3>
            <p className="text-muted-foreground text-xs">{periodLabel}</p>
            {series.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No attendance recorded in this range.
              </p>
            ) : (
              <ul
                className="flex flex-col gap-1.5"
                aria-label="Worked hours by day"
              >
                {series.map((d) => (
                  <li key={d.date} className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground w-20 shrink-0">
                      {d.date.slice(5)}
                    </span>
                    <span className="bg-muted h-2.5 flex-1 overflow-hidden rounded-full">
                      <span
                        className="bg-primary block h-full rounded-full"
                        style={{
                          width: `${truncated ? 0 : (d.workedSeconds / maxWorked) * 100}%`,
                        }}
                      />
                    </span>
                    <span className="w-24 shrink-0 text-right tabular-nums">
                      {exact(hours(d.workedSeconds), truncated)} · {d.people}p
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-2 pt-5">
            <h3 className="text-sm font-semibold">
              {canManage ? "By employee" : "My hours"}
            </h3>
            {employees.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No attendance recorded in this range.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5" aria-label="By employee">
                {employees.map((e) => (
                  <li
                    key={e.profileId}
                    className="flex items-center gap-2 text-xs"
                  >
                    <span className="w-32 shrink-0 truncate font-medium">
                      {e.name}
                    </span>
                    <span className="bg-muted h-2.5 flex-1 overflow-hidden rounded-full">
                      <span
                        className="bg-primary block h-full rounded-full"
                        style={{
                          width: `${truncated ? 0 : (e.workedSeconds / maxEmp) * 100}%`,
                        }}
                      />
                    </span>
                    <span className="w-28 shrink-0 text-right tabular-nums">
                      {exact(hours(e.workedSeconds), truncated)} · {e.days}d
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <p className="text-muted-foreground text-xs">
        Worked is elapsed time minus recorded breaks. Payable is shown
        separately and counts only shifts whose breaks are all decided. A day
        with no records is “no attendance”, not an absence.
      </p>
    </div>
  );
}

/* ---------------- Records (grouped) ---------------- */

export function EmployeeGroups({
  rows,
  today,
  truncated,
  renderRows,
}: {
  rows: readonly NativeReportRow[];
  today: string;
  truncated: boolean;
  renderRows: (rows: readonly NativeReportRow[]) => ReactNode;
}) {
  const groups = useMemo(() => summarizeEmployees(rows, today), [rows, today]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <div className="flex flex-col gap-3" data-testid="attendance-groups">
      {groups.map((g: EmployeeSummary) => {
        const open = !collapsed.has(g.profileId);
        const Chevron = open ? ChevronDown : ChevronRight;
        return (
          <section
            key={g.profileId}
            className="border-border bg-card rounded-xl border"
          >
            <button
              type="button"
              className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left"
              aria-expanded={open}
              onClick={() => toggle(g.profileId)}
            >
              <Chevron className="size-4 shrink-0" aria-hidden="true" />
              <span className="font-semibold">{g.name}</span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {exact(hours(g.workedSeconds), truncated)} worked · {g.days} day
                {g.days === 1 ? "" : "s"} · {g.shifts} shift
                {g.shifts === 1 ? "" : "s"}
              </span>
              {g.openShifts > 0 ? (
                <Badge tone="accent">{g.openShifts} open</Badge>
              ) : null}
              {g.needsAttention > 0 ? (
                <Badge tone="warning">{g.needsAttention} need attention</Badge>
              ) : null}
            </button>
            {open ? (
              <div className="border-border border-t px-4 pb-3">
                {renderRows(g.rows)}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/* ---------------- Calendar + day detail ---------------- */

export function AttendanceCalendar({
  rows,
  today,
  truncated,
  rangeStart,
  rangeEnd,
  timeZone,
  nowMs,
  canManage,
  renderAction,
}: {
  rows: readonly NativeReportRow[];
  today: string;
  truncated: boolean;
  rangeStart: string;
  rangeEnd: string;
  timeZone: string;
  nowMs: number;
  canManage: boolean;
  renderAction: (row: NativeReportRow) => ReactNode;
}) {
  const [mode, setMode] = useState<"month" | "week">("month");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayView, setDayView] = useState<"list" | "timeline">("list");
  const anchor = selectedDate && mode === "week" ? selectedDate : rangeStart;
  const cells = useMemo(
    () => calendarCells(anchor, rows, today, mode),
    [anchor, rows, today, mode],
  );
  const detail = useMemo(
    () => (selectedDate ? dayDetail(selectedDate, rows, nowMs) : null),
    [selectedDate, rows, nowMs],
  );
  const timeline = useMemo(
    () =>
      selectedDate ? hourlyTimeline(selectedDate, rows, timeZone, nowMs) : [],
    [selectedDate, rows, timeZone, nowMs],
  );
  const inRange = (d: string) => d >= rangeStart && d <= rangeEnd;
  const maxPeople = Math.max(1, ...timeline.map((t) => t.people));

  return (
    <div
      className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]"
      data-testid="attendance-calendar"
    >
      <Card>
        <CardContent className="flex flex-col gap-3 pt-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              {new Intl.DateTimeFormat("en-US", {
                timeZone: "UTC",
                month: "long",
                year: "numeric",
              }).format(new Date(`${anchor.slice(0, 7)}-01T00:00:00Z`))}
            </h3>
            <div role="group" aria-label="Calendar span" className="flex gap-1">
              {(["month", "week"] as const).map((m) => (
                <Button
                  key={m}
                  type="button"
                  size="sm"
                  variant={mode === m ? "default" : "outline"}
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                >
                  {m === "month" ? "Month" : "Week"}
                </Button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {WEEKDAYS.map((w) => (
              <span key={w} className="text-muted-foreground py-1">
                {w}
              </span>
            ))}
            {cells.map((c) => {
              const active = inRange(c.date);
              const sel = c.date === selectedDate;
              const label = active
                ? c.sessions === 0
                  ? `${c.date}: no attendance`
                  : `${c.date}: ${c.people} people, ${truncated ? "hours withheld" : hours(c.workedSeconds)}, ${c.sessions} shifts`
                : `${c.date}: outside the selected period`;
              return (
                <button
                  key={c.date}
                  type="button"
                  disabled={!active}
                  aria-label={label}
                  aria-pressed={sel}
                  data-date={c.date}
                  onClick={() => setSelectedDate(c.date)}
                  className={`min-h-16 rounded-lg border p-1.5 text-left align-top text-[11px] ${
                    sel ? "border-primary bg-primary/10" : "border-border"
                  } ${c.inMonth ? "" : "opacity-50"} disabled:opacity-35`}
                >
                  <span className="block font-semibold">
                    {Number(c.date.slice(8))}
                  </span>
                  {active && c.sessions > 0 ? (
                    <span className="text-muted-foreground block tabular-nums">
                      {c.people} · {truncated ? "—" : hours(c.workedSeconds)}
                    </span>
                  ) : null}
                  {c.needsAttention ? (
                    <span className="text-warn block">Needs review</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <p className="text-muted-foreground text-xs">
            Each day shows people on the clock and worked hours. A day without
            records is “no attendance”, not an absence.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent
          className="flex flex-col gap-3 pt-5"
          data-testid="attendance-day-detail"
        >
          {!detail ? (
            <p className="text-muted-foreground text-sm">
              Select a day to see who worked and when.
            </p>
          ) : (
            <>
              <div>
                <h3 className="font-semibold">{prettyDay(detail.date)}</h3>
                <p className="text-muted-foreground text-xs tabular-nums">
                  {detail.employees.length} people · {detail.sessions} shifts ·{" "}
                  {exact(hours(detail.workedSeconds), truncated)} worked · peak{" "}
                  {detail.peakOnClock} on the clock
                </p>
              </div>
              <div role="group" aria-label="Day view" className="flex gap-1">
                {(["list", "timeline"] as const).map((v) => (
                  <Button
                    key={v}
                    type="button"
                    size="sm"
                    variant={dayView === v ? "default" : "outline"}
                    aria-pressed={dayView === v}
                    onClick={() => setDayView(v)}
                  >
                    {v === "list" ? "List" : "Timeline"}
                  </Button>
                ))}
              </div>
              {detail.sessions === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No attendance recorded this day.
                </p>
              ) : dayView === "list" ? (
                <ul className="flex flex-col gap-3">
                  {detail.employees.map((e) => (
                    <li key={e.profileId} className="text-sm">
                      <div className="flex justify-between gap-2">
                        <span className="font-medium">{e.name}</span>
                        <span className="tabular-nums">
                          {exact(hours(e.workedSeconds), truncated)}
                        </span>
                      </div>
                      <ul className="text-muted-foreground mt-1 flex flex-col gap-1 text-xs">
                        {e.shifts.map((s) => (
                          <li
                            key={s.sessionId}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="tabular-nums">
                              {formatLocalTime(s.clockInAt, timeZone)} –{" "}
                              {s.clockOutAt
                                ? formatLocalTime(s.clockOutAt, timeZone)
                                : "open"}{" "}
                              {timeZoneAbbreviation(s.clockInAt, timeZone)}
                              {workedSecondsOf(s) !== null
                                ? ` · ${hours(workedSecondsOf(s) ?? 0)}`
                                : ""}
                            </span>
                            {canManage || s.correctionCount > 0
                              ? renderAction(s)
                              : null}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              ) : (
                <ol
                  aria-label="People on the clock by hour"
                  className="flex flex-col gap-0.5"
                >
                  {timeline.map((t) => (
                    <li
                      key={t.hour}
                      className="flex items-center gap-2 text-[11px]"
                    >
                      <span className="text-muted-foreground w-10 tabular-nums">
                        {String(t.hour).padStart(2, "0")}:00
                      </span>
                      <span className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
                        <span
                          className="bg-primary block h-full rounded-full"
                          style={{ width: `${(t.people / maxPeople) * 100}%` }}
                        />
                      </span>
                      <span className="w-4 text-right tabular-nums">
                        {t.people}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              <p className="text-muted-foreground text-xs">
                Peak counts each person on the clock once, breaks included.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
