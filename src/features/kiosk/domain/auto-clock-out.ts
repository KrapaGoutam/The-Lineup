// V2.0.14 Phase 3. Pure helpers for the automatic clock-out schedule editor and the review
// inbox. No clock, locale or time zone is read here: times are workspace wall-clock "HH:MM".

export interface ScheduleDay {
  readonly weekday: number; // ISO: 1 = Monday ... 7 = Sunday
  /** The time RECORDED as the clock-out. Null means no automatic clock-out that day. */
  readonly fallback: string | null;
  /** When the system CHECKS for still-open shifts. Same service date as the fallback. */
  readonly deadline: string;
}

export const DEFAULT_DEADLINE = "23:59";

export const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export function weekdayName(weekday: number): string {
  return WEEKDAY_NAMES[weekday - 1] ?? "";
}

/** Seven days, nothing recorded: the starting point before an owner configures anything. */
export function emptySchedule(): ScheduleDay[] {
  return [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    fallback: null,
    deadline: DEFAULT_DEADLINE,
  }));
}

/** Always seven rows in weekday order, whatever the server returned. */
export function normalizeSchedule(
  rows: ReadonlyArray<ScheduleDay>,
): ScheduleDay[] {
  const byDay = new Map(rows.map((r) => [r.weekday, r]));
  return emptySchedule().map((blank) => byDay.get(blank.weekday) ?? blank);
}

/**
 * Copies one day's two times onto the chosen days. It never copies anything else: whether
 * automation is on, the time zone and authorization are not part of a schedule row.
 */
export function copyDay(
  schedule: ReadonlyArray<ScheduleDay>,
  from: number,
  to: ReadonlyArray<number>,
): ScheduleDay[] {
  const source = schedule.find((d) => d.weekday === from);
  if (!source) return [...schedule];
  const targets = new Set(to.filter((d) => d !== from));
  return schedule.map((d) =>
    targets.has(d.weekday)
      ? { ...d, fallback: source.fallback, deadline: source.deadline }
      : d,
  );
}

export type ScheduleErrors = Partial<
  Record<number, { fallback?: string; deadline?: string }>
>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The same rules the database enforces, so the screen can explain before it submits. */
export function validateSchedule(
  schedule: ReadonlyArray<ScheduleDay>,
): ScheduleErrors {
  const errors: ScheduleErrors = {};
  for (const d of schedule) {
    const e: { fallback?: string; deadline?: string } = {};
    if (!TIME.test(d.deadline)) e.deadline = "Enter a valid time.";
    if (d.fallback !== null && !TIME.test(d.fallback))
      e.fallback = "Enter a valid time.";
    if (
      !e.fallback &&
      !e.deadline &&
      d.fallback !== null &&
      d.fallback > d.deadline
    )
      e.fallback = "The recorded time cannot be later than the check time.";
    if (e.fallback || e.deadline) errors[d.weekday] = e;
  }
  return errors;
}

export function scheduleEquals(
  a: ReadonlyArray<ScheduleDay>,
  b: ReadonlyArray<ScheduleDay>,
): boolean {
  const x = normalizeSchedule(a);
  const y = normalizeSchedule(b);
  return x.every(
    (d, i) => d.fallback === y[i].fallback && d.deadline === y[i].deadline,
  );
}

export function hasAnyFallback(schedule: ReadonlyArray<ScheduleDay>): boolean {
  return schedule.some((d) => d.fallback !== null);
}

/** "17:30" to "5:30 PM". */
export function formatWallTime(time: string | null): string {
  if (!time) return "—";
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Plain-language explanation of why a shift was routed to a person instead of closed. */
export const REASON_TEXT: Record<string, string> = {
  OPEN_BREAK:
    "The employee was still on a break at the deadline. The break length is unknown, so nothing was changed.",
  BREAK_AFTER_FALLBACK:
    "A break was taken after the recorded clock-out time, so closing at that time would be wrong.",
  FALLBACK_BEFORE_CLOCK_IN:
    "The recorded clock-out time is earlier than the clock-in, so it cannot be used.",
  IMPLAUSIBLE_DURATION:
    "Closing at the recorded time would make this shift longer than 16 hours.",
  STALE_BEYOND_CATCHUP:
    "This shift has been open for more than 36 hours past the deadline. It needs a real end time from a person.",
  PERIOD_FROZEN:
    "A payroll period already exists for this employee and month, so the system will not change it.",
  INVALID_SCHEDULE:
    "The schedule for that day was not usable, so nothing was changed.",
  ENGINE_ERROR:
    "The system tried three times and could not close this shift safely.",
  DAY_OFF: "No automatic clock-out is set for that day.",
  NOT_EFFECTIVE: "The schedule had not taken effect for that day yet.",
};

export function reasonText(code: string | null): string {
  if (!code) return "";
  return REASON_TEXT[code] ?? "This shift needs a person to review it.";
}

/** Short label for a preview verdict. The preview is a projection, never a promise. */
export function verdictLabel(
  verdict: "close" | "exception" | "skip",
  alreadyRouted: string | null,
): string {
  if (alreadyRouted === "closed") return "Already closed automatically";
  if (alreadyRouted === "exception") return "Already sent to review";
  if (verdict === "close") return "Would be closed";
  if (verdict === "exception") return "Would be sent to review";
  return "Would be left alone";
}
