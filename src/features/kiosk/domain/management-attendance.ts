// V2.0.14 Phase 2. ONE source of truth for every kiosk-management attendance figure.
// The dashboard, calendar, daily popup, timeline, attendance table, print view and CSV all
// call these functions on the same session list, so they cannot disagree. Pure and
// timezone-explicit: nothing here reads the viewer's clock or locale.
import {
  addDays,
  getMonthDates,
  getWeekDates,
} from "@/features/schedules/domain/shift-planning";
import { zonedWallTimeToInstant } from "@/lib/timezone";

/** A shift still open after this many hours, on an earlier service date, is overdue. */
export const OVERDUE_AFTER_HOURS = 16;
export const MAX_RANGE_DAYS = 366;

export type SessionStatus =
  | "active"
  | "on_break"
  | "completed"
  | "auto_clocked_out"
  | "voided";

export interface ManagedBreak {
  readonly id: number;
  readonly start: string;
  readonly end: string | null;
  readonly seconds: number | null;
  readonly classification: "unclassified" | "paid" | "unpaid";
}

export interface ManagedSession {
  readonly id: string;
  readonly profileId: string;
  readonly name: string;
  readonly serviceDate: string;
  readonly status: SessionStatus;
  readonly clockInAt: string;
  readonly clockOutAt: string | null;
  readonly grossSeconds: number | null;
  readonly breakSeconds: number;
  readonly paidBreakSeconds: number;
  readonly unpaidBreakSeconds: number;
  readonly unclassifiedBreakSeconds: number;
  readonly openBreakCount: number;
  readonly netPayableSeconds: number | null;
  readonly version: number;
  readonly correctionCount: number;
  readonly payrollFrozen: boolean;
  /** Persisted: the automatic clock-out engine closed this shift. Survives confirmation. */
  readonly autoClosed?: boolean;
  /** open = awaiting a person; confirmed / corrected / acknowledged = resolved. */
  readonly autoReview?:
    | "open"
    | "confirmed"
    | "corrected"
    | "acknowledged"
    | null;
  readonly autoDeadlineAt?: string | null;
  readonly autoProcessedAt?: string | null;
  readonly breaks: readonly ManagedBreak[];
}

/** A shift the automatic engine closed, whether or not a person has reviewed it yet. */
/** The one wording for an automatic clock-out, used by the CSV and the printed report. */
export function autoClockOutLabel(
  s: Pick<ManagedSession, "status" | "autoClosed" | "autoReview">,
): string | null {
  if (!isAutoClosed(s)) return null;
  if (s.autoReview === "open") return "Auto clock-out (needs review)";
  if (s.autoReview) return "Auto clock-out (reviewed)";
  return "Auto clock-out";
}

export function isAutoClosed(
  s: Pick<ManagedSession, "status" | "autoClosed">,
): boolean {
  return s.autoClosed === true || s.status === "auto_clocked_out";
}

// ---------------------------------------------------------------- periods

export type PeriodSelection =
  | { type: "today" }
  | { type: "yesterday" }
  | { type: "this_week" }
  | { type: "last_week" }
  | { type: "this_month" }
  | { type: "last_month" }
  | { type: "month"; year: number; month: number }
  | { type: "custom"; start: string; end: string };

export interface ResolvedPeriod {
  readonly start: string;
  readonly end: string;
  readonly label: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function daysBetween(start: string, end: string): number {
  return Math.round(
    (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) /
      86_400_000,
  );
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function monthBounds(year: number, month1: number) {
  const dates = getMonthDates(`${year}-${String(month1).padStart(2, "0")}-01`);
  return { start: dates[0], end: dates[dates.length - 1] };
}

/** Inclusive date range for a period, anchored on the workspace's local "today". */
export function resolvePeriod(
  selection: PeriodSelection,
  today: string,
): ResolvedPeriod | null {
  const [year, month] = today.split("-").map(Number);
  switch (selection.type) {
    case "today":
      return { start: today, end: today, label: "Today" };
    case "yesterday": {
      const d = addDays(today, -1);
      return { start: d, end: d, label: "Yesterday" };
    }
    case "this_week": {
      const w = getWeekDates(today);
      return { start: w[0], end: w[6], label: "This week" };
    }
    case "last_week": {
      const w = getWeekDates(addDays(today, -7));
      return { start: w[0], end: w[6], label: "Last week" };
    }
    case "this_month":
      return { ...monthBounds(year, month), label: "This month" };
    case "last_month": {
      const y = month === 1 ? year - 1 : year;
      const m = month === 1 ? 12 : month - 1;
      return { ...monthBounds(y, m), label: "Last month" };
    }
    case "month": {
      if (
        !Number.isInteger(selection.year) ||
        !Number.isInteger(selection.month) ||
        selection.month < 1 ||
        selection.month > 12 ||
        selection.year < 2000 ||
        selection.year > 2100
      )
        return null;
      return {
        ...monthBounds(selection.year, selection.month),
        label: `${MONTH_NAMES[selection.month - 1]} ${selection.year}`,
      };
    }
    case "custom": {
      if (!isIsoDate(selection.start) || !isIsoDate(selection.end)) return null;
      const span = daysBetween(selection.start, selection.end);
      if (span < 0 || span > MAX_RANGE_DAYS) return null;
      return {
        start: selection.start,
        end: selection.end,
        label: `${selection.start} to ${selection.end}`,
      };
    }
  }
}

// ---------------------------------------------------------------- per-session facts

export type SessionState = "voided" | "completed" | "open" | "overdue";

export function isOpen(s: Pick<ManagedSession, "status">): boolean {
  return s.status === "active" || s.status === "on_break";
}

/** Open, started on an earlier service date, and open longer than the overdue threshold. */
export function isOverdue(
  s: Pick<ManagedSession, "status" | "serviceDate" | "clockInAt">,
  nowMs: number,
  today: string,
): boolean {
  if (!isOpen(s) || s.serviceDate >= today) return false;
  return nowMs - Date.parse(s.clockInAt) > OVERDUE_AFTER_HOURS * 3_600_000;
}

export function sessionState(
  s: ManagedSession,
  nowMs: number,
  today: string,
): SessionState {
  if (s.status === "voided") return "voided";
  if (!isOpen(s)) return "completed";
  return isOverdue(s, nowMs, today) ? "overdue" : "open";
}

/** Break time that counts against the shift so far (closed breaks plus an open one). */
function breakSecondsAt(s: ManagedSession, nowMs: number): number {
  let total = 0;
  for (const b of s.breaks) {
    const start = Date.parse(b.start);
    const end = b.end ? Date.parse(b.end) : nowMs;
    total += Math.max(0, Math.floor((end - start) / 1000));
  }
  return total;
}

/** Actual time worked: shift length minus every break, whether or not pay-classified. */
export function workedSeconds(s: ManagedSession, nowMs: number): number {
  if (s.status === "voided") return 0;
  const end = s.clockOutAt ? Date.parse(s.clockOutAt) : nowMs;
  const gross = Math.max(0, Math.floor((end - Date.parse(s.clockInAt)) / 1000));
  return Math.max(0, gross - breakSecondsAt(s, nowMs));
}

/** A finished shift whose break pay is not fully classified has no payable figure yet. */
export function needsBreakReview(s: ManagedSession): boolean {
  return !isOpen(s) && s.status !== "voided" && s.netPayableSeconds === null;
}

// ---------------------------------------------------------------- dashboard

export interface DashboardMetrics {
  readonly now: {
    readonly currentlyWorking: number;
    readonly onBreak: number;
    readonly totalClockedIn: number;
    readonly liveWorkingSeconds: number;
    readonly missingClockOuts: number;
  };
  readonly period: {
    readonly employeesWorked: number;
    /** Payable time of finished shifts whose breaks are fully classified. */
    readonly completedPayableSeconds: number;
    /** Actual time worked in the same finished shifts (breaks removed). */
    readonly completedWorkedSeconds: number;
    readonly completedShifts: number;
    readonly shiftsNeedingBreakReview: number;
    readonly automaticClockOuts: number;
    /** Automatic clock-outs still waiting for a person to confirm or correct. */
    readonly automaticClockOutsAwaitingReview: number;
    readonly automaticClockOutsEnabled: boolean;
  };
}

export function inRange(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

export function computeDashboard(
  sessions: readonly ManagedSession[],
  period: Pick<ResolvedPeriod, "start" | "end">,
  nowMs: number,
  today: string,
  automaticClockOutEnabled = false,
): DashboardMetrics {
  let working = 0;
  let onBreak = 0;
  let live = 0;
  let missing = 0;
  for (const s of sessions) {
    if (!isOpen(s)) continue;
    if (s.status === "on_break") onBreak += 1;
    else working += 1;
    live += workedSeconds(s, nowMs);
    if (isOverdue(s, nowMs, today)) missing += 1;
  }
  const worked = new Set<string>();
  let payable = 0;
  let actual = 0;
  let shifts = 0;
  let review = 0;
  let auto = 0;
  let autoOpen = 0;
  for (const s of sessions) {
    if (
      s.status === "voided" ||
      !inRange(s.serviceDate, period.start, period.end)
    )
      continue;
    worked.add(s.profileId);
    if (isAutoClosed(s)) {
      auto += 1;
      if (s.autoReview === "open") autoOpen += 1;
    }
    if (isOpen(s)) continue;
    shifts += 1;
    actual += workedSeconds(s, nowMs);
    if (s.netPayableSeconds === null) review += 1;
    else payable += s.netPayableSeconds;
  }
  return {
    now: {
      currentlyWorking: working,
      onBreak,
      totalClockedIn: working + onBreak,
      liveWorkingSeconds: live,
      missingClockOuts: missing,
    },
    period: {
      employeesWorked: worked.size,
      completedPayableSeconds: payable,
      completedWorkedSeconds: actual,
      completedShifts: shifts,
      shiftsNeedingBreakReview: review,
      automaticClockOuts: auto,
      automaticClockOutsAwaitingReview: autoOpen,
      automaticClockOutsEnabled: automaticClockOutEnabled,
    },
  };
}

// ---------------------------------------------------------------- calendar

export type DayStatus =
  | "none"
  | "needs_clock_out"
  | "in_progress"
  | "break_review"
  | "complete";

export interface DaySummary {
  readonly date: string;
  readonly employees: number;
  readonly sessionCount: number;
  readonly payableSeconds: number;
  readonly workedSeconds: number;
  readonly overdueCount: number;
  readonly openCount: number;
  readonly reviewCount: number;
  readonly status: DayStatus;
}

export function sessionsOnDate(
  sessions: readonly ManagedSession[],
  date: string,
): ManagedSession[] {
  return sessions
    .filter((s) => s.status !== "voided" && s.serviceDate === date)
    .sort(
      (a, b) =>
        Date.parse(a.clockInAt) - Date.parse(b.clockInAt) ||
        a.id.localeCompare(b.id),
    );
}

export function summarizeDay(
  sessions: readonly ManagedSession[],
  date: string,
  nowMs: number,
  today: string,
): DaySummary {
  const day = sessionsOnDate(sessions, date);
  let payable = 0;
  let actual = 0;
  let overdue = 0;
  let open = 0;
  let review = 0;
  for (const s of day) {
    actual += workedSeconds(s, nowMs);
    if (isOpen(s)) {
      open += 1;
      if (isOverdue(s, nowMs, today)) overdue += 1;
    } else if (s.netPayableSeconds === null) review += 1;
    else payable += s.netPayableSeconds;
  }
  const status: DayStatus =
    day.length === 0
      ? "none"
      : overdue > 0
        ? "needs_clock_out"
        : open > 0
          ? "in_progress"
          : review > 0
            ? "break_review"
            : "complete";
  return {
    date,
    employees: new Set(day.map((s) => s.profileId)).size,
    sessionCount: day.length,
    payableSeconds: payable,
    workedSeconds: actual,
    overdueCount: overdue,
    openCount: open,
    reviewCount: review,
    status,
  };
}

/** Monday-first weeks covering a month; days outside the month are flagged. */
export function monthGrid(
  year: number,
  month1: number,
): Array<Array<{ date: string; inMonth: boolean }>> {
  const first = `${year}-${String(month1).padStart(2, "0")}-01`;
  const days = getMonthDates(first);
  const last = days[days.length - 1];
  const start = getWeekDates(first)[0];
  const end = getWeekDates(last)[6];
  const weeks: Array<Array<{ date: string; inMonth: boolean }>> = [];
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 7)) {
    weeks.push(
      getWeekDates(cursor).map((date) => ({
        date,
        inMonth: date >= days[0] && date <= last,
      })),
    );
  }
  return weeks;
}

export function weekDays(anchor: string): string[] {
  return getWeekDates(anchor);
}

// ---------------------------------------------------------------- timeline

export interface TimelineBreak {
  readonly startMs: number;
  readonly endMs: number;
}

export interface TimelineBar {
  readonly sessionId: string;
  readonly profileId: string;
  readonly name: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly continuesBefore: boolean;
  readonly continuesAfter: boolean;
  readonly open: boolean;
  readonly breaks: readonly TimelineBreak[];
}

export interface TimelineEmployee {
  readonly profileId: string;
  readonly name: string;
  readonly bars: readonly TimelineBar[];
  /** Seconds physically on the clock inside this calendar day, breaks removed, overlaps merged. */
  readonly workedSeconds: number;
}

export interface DayTimeline {
  readonly date: string;
  readonly dayStartMs: number;
  readonly dayEndMs: number;
  readonly employees: readonly TimelineEmployee[];
}

function unionSeconds(intervals: ReadonlyArray<[number, number]>): number {
  const sorted = [...intervals]
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let curStart = 0;
  let curEnd = 0;
  let started = false;
  for (const [a, b] of sorted) {
    if (!started) {
      curStart = a;
      curEnd = b;
      started = true;
    } else if (a <= curEnd) curEnd = Math.max(curEnd, b);
    else {
      total += curEnd - curStart;
      curStart = a;
      curEnd = b;
    }
  }
  if (started) total += curEnd - curStart;
  return Math.floor(total / 1000);
}

/**
 * Real working intervals on one LOCAL calendar day. A shift that began before midnight or
 * runs past it appears on both days at its true clock times; the day is the real span
 * between two local midnights, so it is 23 or 25 hours long on a DST change.
 */
export function timelineForDate(
  sessions: readonly ManagedSession[],
  date: string,
  timeZone: string,
  nowMs: number,
): DayTimeline {
  const dayStartMs = zonedWallTimeToInstant({
    date,
    time: "00:00",
    timeZone,
  }).getTime();
  const dayEndMs = zonedWallTimeToInstant({
    date: addDays(date, 1),
    time: "00:00",
    timeZone,
  }).getTime();
  const byProfile = new Map<string, TimelineBar[]>();
  const names = new Map<string, string>();
  for (const s of sessions) {
    if (s.status === "voided") continue;
    const inMs = Date.parse(s.clockInAt);
    const outMs = s.clockOutAt ? Date.parse(s.clockOutAt) : nowMs;
    if (outMs <= dayStartMs || inMs >= dayEndMs) continue;
    const bar: TimelineBar = {
      sessionId: s.id,
      profileId: s.profileId,
      name: s.name,
      startMs: Math.max(inMs, dayStartMs),
      endMs: Math.min(Math.max(outMs, inMs), dayEndMs),
      continuesBefore: inMs < dayStartMs,
      continuesAfter: outMs > dayEndMs,
      open: isOpen(s),
      breaks: s.breaks
        .map((b) => ({
          startMs: Math.max(Date.parse(b.start), dayStartMs),
          endMs: Math.min(b.end ? Date.parse(b.end) : nowMs, dayEndMs),
        }))
        .filter((b) => b.endMs > b.startMs),
    };
    names.set(s.profileId, s.name);
    byProfile.set(s.profileId, [...(byProfile.get(s.profileId) ?? []), bar]);
  }
  const employees = [...byProfile.entries()]
    .map(([profileId, bars]) => {
      const sorted = [...bars].sort((a, b) => a.startMs - b.startMs);
      const working: Array<[number, number]> = [];
      for (const bar of sorted) {
        let cursor = bar.startMs;
        for (const b of [...bar.breaks].sort((x, y) => x.startMs - y.startMs)) {
          if (b.startMs > cursor) working.push([cursor, b.startMs]);
          cursor = Math.max(cursor, b.endMs);
        }
        if (bar.endMs > cursor) working.push([cursor, bar.endMs]);
      }
      return {
        profileId,
        name: names.get(profileId) ?? "",
        bars: sorted,
        workedSeconds: unionSeconds(working),
      };
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) || a.profileId.localeCompare(b.profileId),
    );
  return { date, dayStartMs, dayEndMs, employees };
}

// ---------------------------------------------------------------- reports

export interface EmployeePeriodSummary {
  readonly profileId: string;
  readonly name: string;
  readonly shifts: number;
  readonly daysWorked: number;
  readonly payableSeconds: number;
  readonly workedSeconds: number;
  readonly openShifts: number;
  readonly shiftsNeedingBreakReview: number;
}

export function employeeSummaries(
  sessions: readonly ManagedSession[],
  period: Pick<ResolvedPeriod, "start" | "end">,
  nowMs: number,
): EmployeePeriodSummary[] {
  const map = new Map<
    string,
    {
      name: string;
      shifts: number;
      days: Set<string>;
      payable: number;
      worked: number;
      open: number;
      review: number;
    }
  >();
  for (const s of sessions) {
    if (
      s.status === "voided" ||
      !inRange(s.serviceDate, period.start, period.end)
    )
      continue;
    const e = map.get(s.profileId) ?? {
      name: s.name,
      shifts: 0,
      days: new Set<string>(),
      payable: 0,
      worked: 0,
      open: 0,
      review: 0,
    };
    e.shifts += 1;
    e.days.add(s.serviceDate);
    e.worked += workedSeconds(s, nowMs);
    if (isOpen(s)) e.open += 1;
    else if (s.netPayableSeconds === null) e.review += 1;
    else e.payable += s.netPayableSeconds;
    map.set(s.profileId, e);
  }
  return [...map.entries()]
    .map(([profileId, e]) => ({
      profileId,
      name: e.name,
      shifts: e.shifts,
      daysWorked: e.days.size,
      payableSeconds: e.payable,
      workedSeconds: e.worked,
      openShifts: e.open,
      shiftsNeedingBreakReview: e.review,
    }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) || a.profileId.localeCompare(b.profileId),
    );
}

// ---------------------------------------------------------------- bulk helpers

export interface ClockOutCandidates {
  readonly eligible: ManagedSession[];
  /** Open shifts excluded from All Clock Out because they need an explicit end time. */
  readonly overdue: ManagedSession[];
}

export function clockOutCandidates(
  sessions: readonly ManagedSession[],
  nowMs: number,
  today: string,
): ClockOutCandidates {
  const open = sessions.filter(isOpen);
  const sort = (a: ManagedSession, b: ManagedSession) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  return {
    eligible: open.filter((s) => !isOverdue(s, nowMs, today)).sort(sort),
    overdue: open.filter((s) => isOverdue(s, nowMs, today)).sort(sort),
  };
}

/** Spreadsheet apps treat a leading = + - @ as a formula; neutralise it. */
export function csvField(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text) && typeof value === "string") text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
