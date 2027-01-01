import type { NativeReportRow } from "./native-report";
import { classifySessionState } from "./native-report";
import { zonedWallTimeToInstant } from "@/lib/timezone";

/**
 * Pure figures behind the Attendance workspace (Overview, Records, Calendar, day detail).
 * One list of report rows feeds every view, so a figure shown in one place is the figure
 * shown in every other. Nothing here is a payroll rule: "Worked" is elapsed time minus
 * recorded breaks, and "Payable" stays a separate, resolved-only figure.
 *
 * No absence, lateness or overtime is inferred, ever: a day without records is "no
 * attendance", not an absence.
 */

export type StatusFilter = "all" | "clocked_in" | "completed" | "voided";

export const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  all: "All statuses",
  clocked_in: "Clocked in",
  completed: "Completed",
  voided: "Voided",
};

export function filterByStatus(
  rows: readonly NativeReportRow[],
  filter: StatusFilter,
): NativeReportRow[] {
  if (filter === "all") return [...rows];
  return rows.filter((r) => {
    const open = r.status === "active" || r.status === "on_break";
    if (filter === "clocked_in") return open;
    if (filter === "voided") return r.status === "voided";
    return !open && r.status !== "voided";
  });
}

const isOpen = (r: Pick<NativeReportRow, "status">) =>
  r.status === "active" || r.status === "on_break";

/** Elapsed time minus recorded breaks for a CLOSED session; null for open / voided. */
export function workedSecondsOf(row: NativeReportRow): number | null {
  if (row.status === "voided" || isOpen(row)) return null;
  if (row.grossElapsedSeconds === null) return null;
  return Math.max(0, row.grossElapsedSeconds - row.totalBreakSeconds);
}

export interface EmployeeSummary {
  readonly profileId: string;
  readonly name: string;
  readonly workedSeconds: number;
  readonly days: number;
  readonly shifts: number;
  readonly openShifts: number;
  readonly needsAttention: number;
  readonly rows: readonly NativeReportRow[];
}

export function summarizeEmployees(
  rows: readonly NativeReportRow[],
  today: string,
): EmployeeSummary[] {
  const byEmployee = new Map<string, NativeReportRow[]>();
  for (const r of rows) {
    const list = byEmployee.get(r.profileId) ?? [];
    list.push(r);
    byEmployee.set(r.profileId, list);
  }
  const out: EmployeeSummary[] = [];
  for (const [profileId, list] of byEmployee) {
    const live = list.filter((r) => r.status !== "voided");
    const days = new Set(live.map((r) => r.serviceDate));
    out.push({
      profileId,
      name: list[0].employeeName,
      workedSeconds: live.reduce((s, r) => s + (workedSecondsOf(r) ?? 0), 0),
      days: days.size,
      shifts: live.length,
      openShifts: live.filter(isOpen).length,
      needsAttention: live.filter(
        (r) =>
          r.status === "auto_clocked_out" ||
          classifySessionState(r, today) === "open_across_midnight",
      ).length,
      rows: [...list].sort((a, b) => b.clockInAt.localeCompare(a.clockInAt)),
    });
  }
  return out.sort(
    (a, b) => b.workedSeconds - a.workedSeconds || a.name.localeCompare(b.name),
  );
}

export interface DailyPoint {
  readonly date: string;
  readonly workedSeconds: number;
  readonly people: number;
  readonly sessions: number;
}

export function dailySeries(rows: readonly NativeReportRow[]): DailyPoint[] {
  const byDate = new Map<string, NativeReportRow[]>();
  for (const r of rows) {
    if (r.status === "voided") continue;
    const list = byDate.get(r.serviceDate) ?? [];
    list.push(r);
    byDate.set(r.serviceDate, list);
  }
  return [...byDate.entries()]
    .map(([date, list]) => ({
      date,
      workedSeconds: list.reduce((s, r) => s + (workedSecondsOf(r) ?? 0), 0),
      people: new Set(list.map((r) => r.profileId)).size,
      sessions: list.length,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface Overview {
  readonly sessions: number;
  readonly closedSessions: number;
  readonly employeeDays: number;
  readonly uniqueDates: number;
  readonly workedSeconds: number;
  readonly payableSeconds: number;
  readonly unresolvedSessions: number;
  readonly breakSeconds: number;
  readonly clockedInNow: number;
  readonly missingClockOut: number;
  readonly autoClosed: number;
  readonly corrections: number;
  readonly avgWorkedPerDaySeconds: number | null;
  readonly avgShiftSeconds: number | null;
}

export function buildOverview(
  rows: readonly NativeReportRow[],
  today: string,
): Overview {
  const live = rows.filter((r) => r.status !== "voided");
  const closed = live.filter((r) => !isOpen(r));
  const worked = closed.reduce((s, r) => s + (workedSecondsOf(r) ?? 0), 0);
  const empDays = new Set(live.map((r) => `${r.profileId}|${r.serviceDate}`));
  const payable = closed.filter((r) => r.netPayableSeconds !== null);
  return {
    sessions: live.length,
    closedSessions: closed.length,
    employeeDays: empDays.size,
    uniqueDates: new Set(live.map((r) => r.serviceDate)).size,
    workedSeconds: worked,
    payableSeconds: payable.reduce((s, r) => s + (r.netPayableSeconds ?? 0), 0),
    unresolvedSessions: closed.length - payable.length,
    breakSeconds: closed.reduce((s, r) => s + r.totalBreakSeconds, 0),
    clockedInNow: live.filter(isOpen).length,
    missingClockOut: live.filter(
      (r) => classifySessionState(r, today) === "open_across_midnight",
    ).length,
    autoClosed: live.filter((r) => r.status === "auto_clocked_out").length,
    corrections: live.filter((r) => r.correctionCount > 0).length,
    avgWorkedPerDaySeconds:
      empDays.size > 0 && closed.length > 0
        ? Math.round(worked / empDays.size)
        : null,
    avgShiftSeconds:
      closed.length > 0 ? Math.round(worked / closed.length) : null,
  };
}

/* ---------------- calendar ---------------- */

export interface CalendarCell {
  readonly date: string;
  readonly inMonth: boolean;
  readonly people: number;
  readonly sessions: number;
  readonly workedSeconds: number;
  readonly open: number;
  readonly needsAttention: boolean;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday-first weeks covering the month of `anchor`. */
export function calendarCells(
  anchor: string,
  rows: readonly NativeReportRow[],
  today: string,
  mode: "month" | "week" = "month",
): CalendarCell[] {
  const first = `${anchor.slice(0, 7)}-01`;
  const monday = (d: string) => {
    const dow = (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
    return addDays(d, -dow);
  };
  let start: string;
  let count: number;
  if (mode === "week") {
    start = monday(anchor);
    count = 7;
  } else {
    start = monday(first);
    const last = addDays(`${addMonth(first)}`, -1);
    const end = addDays(monday(last), 6);
    count =
      Math.round(
        (new Date(`${end}T00:00:00Z`).getTime() -
          new Date(`${start}T00:00:00Z`).getTime()) /
          86_400_000,
      ) + 1;
  }
  const byDate = new Map<string, NativeReportRow[]>();
  for (const r of rows) {
    if (r.status === "voided") continue;
    const list = byDate.get(r.serviceDate) ?? [];
    list.push(r);
    byDate.set(r.serviceDate, list);
  }
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(start, i);
    const list = byDate.get(date) ?? [];
    return {
      date,
      inMonth: mode === "week" || date.slice(0, 7) === anchor.slice(0, 7),
      people: new Set(list.map((r) => r.profileId)).size,
      sessions: list.length,
      workedSeconds: list.reduce((s, r) => s + (workedSecondsOf(r) ?? 0), 0),
      open: list.filter(isOpen).length,
      needsAttention: list.some(
        (r) =>
          r.status === "auto_clocked_out" ||
          classifySessionState(r, today) === "open_across_midnight",
      ),
    };
  });
}

function addMonth(first: string): string {
  const [y, m] = first.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-01`;
}

/* ---------------- day detail ---------------- */

export interface DayEmployee {
  readonly profileId: string;
  readonly name: string;
  readonly workedSeconds: number;
  readonly shifts: readonly NativeReportRow[];
}

export interface DayDetail {
  readonly date: string;
  readonly employees: readonly DayEmployee[];
  readonly sessions: number;
  readonly workedSeconds: number;
  readonly breakSeconds: number;
  readonly peakOnClock: number;
  readonly firstClockIn: string | null;
  readonly lastClockOut: string | null;
}

export function peakConcurrent(
  intervals: ReadonlyArray<readonly [number, number]>,
): number {
  const events: Array<[number, number]> = [];
  for (const [a, b] of intervals) {
    if (b <= a) continue;
    events.push([a, 1], [b, -1]);
  }
  // A clock-out and a clock-in at the same instant never overlap: ends sort first.
  events.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0;
  let peak = 0;
  for (const [, delta] of events) {
    cur += delta;
    if (cur > peak) peak = cur;
  }
  return peak;
}

export function dayDetail(
  date: string,
  rows: readonly NativeReportRow[],
  nowMs: number,
): DayDetail {
  const list = rows.filter(
    (r) => r.serviceDate === date && r.status !== "voided",
  );
  const byEmp = new Map<string, NativeReportRow[]>();
  for (const r of list) {
    const l = byEmp.get(r.profileId) ?? [];
    l.push(r);
    byEmp.set(r.profileId, l);
  }
  const employees: DayEmployee[] = [...byEmp.entries()]
    .map(([profileId, shifts]) => ({
      profileId,
      name: shifts[0].employeeName,
      workedSeconds: shifts.reduce((s, r) => s + (workedSecondsOf(r) ?? 0), 0),
      shifts: [...shifts].sort((a, b) =>
        a.clockInAt.localeCompare(b.clockInAt),
      ),
    }))
    .sort((a, b) => a.shifts[0].clockInAt.localeCompare(b.shifts[0].clockInAt));
  const intervals = list.map(
    (r) =>
      [
        new Date(r.clockInAt).getTime(),
        r.clockOutAt ? new Date(r.clockOutAt).getTime() : nowMs,
      ] as const,
  );
  const ins = list.map((r) => r.clockInAt).sort();
  const outs = list
    .map((r) => r.clockOutAt)
    .filter((v): v is string => v !== null)
    .sort();
  return {
    date,
    employees,
    sessions: list.length,
    workedSeconds: employees.reduce((s, e) => s + e.workedSeconds, 0),
    breakSeconds: list.reduce(
      (s, r) => s + (isOpen(r) ? 0 : r.totalBreakSeconds),
      0,
    ),
    // Peak on the clock counts every distinct person clocked in, breaks included.
    peakOnClock: peakConcurrent(intervals),
    firstClockIn: ins[0] ?? null,
    lastClockOut: outs[outs.length - 1] ?? null,
  };
}

export interface HourBucket {
  readonly hour: number;
  readonly people: number;
}

/** Distinct people clocked in during each local hour of the service date. */
export function hourlyTimeline(
  date: string,
  rows: readonly NativeReportRow[],
  timeZone: string,
  nowMs: number,
): HourBucket[] {
  const list = rows.filter(
    (r) => r.serviceDate === date && r.status !== "voided",
  );
  const starts = Array.from({ length: 24 }, (_, h) =>
    zonedWallTimeToInstant({
      date,
      time: `${String(h).padStart(2, "0")}:00`,
      timeZone,
    }).getTime(),
  );
  const dayEnd = zonedWallTimeToInstant({
    date: addDays(date, 1),
    time: "00:00",
    timeZone,
  }).getTime();
  return starts.map((from, hour) => {
    const to = hour === 23 ? dayEnd : starts[hour + 1];
    const ids = new Set<string>();
    for (const r of list) {
      const a = new Date(r.clockInAt).getTime();
      const b = r.clockOutAt ? new Date(r.clockOutAt).getTime() : nowMs;
      if (a < to && b > from) ids.add(r.profileId);
    }
    return { hour, people: ids.size };
  });
}
