// CSV builders for the kiosk attendance report. They consume the SAME session list and the
// SAME calculation functions as every screen, so exports cannot drift from what is shown.
import { formatLocalTime } from "@/features/attendance/domain/native-report";
import {
  csvField,
  employeeSummaries,
  inRange,
  isAutoClosed,
  isOpen,
  needsBreakReview,
  workedSeconds,
  type ManagedSession,
  type ResolvedPeriod,
} from "./management-attendance";

const hoursText = (seconds: number | null) =>
  seconds === null ? "" : (seconds / 3600).toFixed(2);

function line(cells: Array<string | number>) {
  return cells.map(csvField).join(",");
}

export function buildShiftsCsv(
  sessions: readonly ManagedSession[],
  period: Pick<ResolvedPeriod, "start" | "end">,
  timeZone: string,
  nowMs: number,
): string {
  const rows = sessions
    .filter(
      (s) =>
        s.status !== "voided" &&
        inRange(s.serviceDate, period.start, period.end),
    )
    .sort(
      (a, b) =>
        a.serviceDate.localeCompare(b.serviceDate) ||
        a.name.localeCompare(b.name) ||
        Date.parse(a.clockInAt) - Date.parse(b.clockInAt),
    );
  const out = [
    line([
      "Employee",
      "Service date",
      "Clock in",
      "Clock out",
      "Status",
      "Worked hours",
      "Payable hours",
      "Break review needed",
      "Edited",
    ]),
  ];
  for (const s of rows)
    out.push(
      line([
        s.name,
        s.serviceDate,
        formatLocalTime(s.clockInAt, timeZone),
        s.clockOutAt ? formatLocalTime(s.clockOutAt, timeZone) : "",
        isOpen(s)
          ? "Open"
          : isAutoClosed(s)
            ? s.autoReview === "open"
              ? "Auto clock-out (needs review)"
              : s.autoReview
                ? "Auto clock-out (reviewed)"
                : "Auto clock-out"
            : "Completed",
        hoursText(workedSeconds(s, nowMs)),
        isOpen(s) ? "" : hoursText(s.netPayableSeconds),
        needsBreakReview(s) ? "Yes" : "No",
        s.correctionCount > 0 ? "Yes" : "No",
      ]),
    );
  return out.join("\r\n");
}

export function buildTotalsCsv(
  sessions: readonly ManagedSession[],
  period: Pick<ResolvedPeriod, "start" | "end">,
  nowMs: number,
): string {
  const people = employeeSummaries(sessions, period, nowMs);
  const out = [
    line([
      "Employee",
      "Days worked",
      "Shifts",
      "Worked hours",
      "Payable hours",
      "Open shifts",
      "Shifts needing break review",
    ]),
  ];
  for (const p of people)
    out.push(
      line([
        p.name,
        p.daysWorked,
        p.shifts,
        hoursText(p.workedSeconds),
        hoursText(p.payableSeconds),
        p.openShifts,
        p.shiftsNeedingBreakReview,
      ]),
    );
  out.push(
    line([
      "All employees",
      "",
      people.reduce((n, p) => n + p.shifts, 0),
      hoursText(people.reduce((n, p) => n + p.workedSeconds, 0)),
      hoursText(people.reduce((n, p) => n + p.payableSeconds, 0)),
      people.reduce((n, p) => n + p.openShifts, 0),
      people.reduce((n, p) => n + p.shiftsNeedingBreakReview, 0),
    ]),
  );
  return out.join("\r\n");
}
