import { describe, expect, it } from "vitest";

import {
  buildOverview,
  calendarCells,
  dailySeries,
  dayDetail,
  filterByStatus,
  hourlyTimeline,
  peakConcurrent,
  summarizeEmployees,
  workedSecondsOf,
} from "./attendance-workspace";
import {
  NATIVE_REPORT_SOURCE,
  summarizeNativeReport,
  type NativeReportRow,
} from "./native-report";

const TZ = "America/Chicago";
function row(o: Partial<NativeReportRow> & { id: string }): NativeReportRow {
  const { id, ...rest } = o;
  return {
    sessionId: id,
    profileId: "p1",
    employeeName: "Ann",
    locationId: "L",
    serviceDate: "2026-12-10",
    status: "completed",
    clockInAt: "2026-12-10T15:00:00Z",
    clockOutAt: "2026-12-10T21:00:00Z",
    grossElapsedSeconds: 6 * 3600,
    totalBreakSeconds: 1800,
    paidBreakSeconds: 0,
    unpaidBreakSeconds: 1800,
    unclassifiedBreakSeconds: 0,
    openBreakCount: 0,
    breakCount: 1,
    breakPolicyResolved: true,
    netPayableSeconds: 6 * 3600 - 1800,
    version: 1,
    correctionCount: 0,
    lastCorrectedAt: null,
    source: NATIVE_REPORT_SOURCE,
    timeZone: TZ,
    ...rest,
  };
}

const rows: NativeReportRow[] = [
  row({ id: "a" }),
  row({
    id: "b",
    profileId: "p2",
    employeeName: "Bo",
    clockInAt: "2026-12-10T17:00:00Z",
    clockOutAt: "2026-12-10T23:00:00Z",
  }),
  row({
    id: "c",
    serviceDate: "2026-12-11",
    clockInAt: "2026-12-11T15:00:00Z",
    clockOutAt: "2026-12-11T19:00:00Z",
    grossElapsedSeconds: 4 * 3600,
    totalBreakSeconds: 0,
    netPayableSeconds: 4 * 3600,
  }),
  row({ id: "v", status: "voided", profileId: "p3", employeeName: "Cy" }),
  row({
    id: "o",
    profileId: "p3",
    employeeName: "Cy",
    status: "active",
    serviceDate: "2026-12-09",
    clockInAt: "2026-12-09T20:00:00Z",
    clockOutAt: null,
    grossElapsedSeconds: null,
    netPayableSeconds: null,
  }),
];

describe("attendance workspace figures", () => {
  it("Worked is elapsed minus breaks, closed sessions only; voided and open are excluded", () => {
    expect(workedSecondsOf(rows[0])).toBe(5.5 * 3600);
    expect(workedSecondsOf(rows[3])).toBeNull();
    expect(workedSecondsOf(rows[4])).toBeNull();
  });

  it("every view reconciles: overview, employees, daily series and calendar sum to one number", () => {
    const today = "2026-12-12";
    const overview = buildOverview(rows, today);
    const employees = summarizeEmployees(rows, today);
    const daily = dailySeries(rows);
    const cal = calendarCells("2026-12-15", rows, today);
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const worked = 5.5 * 3600 * 2 + 4 * 3600;
    expect(overview.workedSeconds).toBe(worked);
    expect(sum(employees.map((e) => e.workedSeconds))).toBe(worked);
    expect(sum(daily.map((d) => d.workedSeconds))).toBe(worked);
    expect(sum(cal.map((c) => c.workedSeconds))).toBe(worked);
    // And it matches the existing report's own totals (gross - breaks of closed sessions).
    const t = summarizeNativeReport(rows);
    expect(t.grossSeconds - t.breakSeconds).toBe(worked);
  });

  it("payable stays separate and a lower bound when a break is unresolved", () => {
    const o = buildOverview(
      [...rows, row({ id: "u", profileId: "p9", netPayableSeconds: null })],
      "2026-12-12",
    );
    expect(o.unresolvedSessions).toBe(1);
    expect(o.payableSeconds).toBe(5.5 * 3600 * 2 + 4 * 3600);
  });

  it("flags a shift open from an earlier date as missing clock-out, not as absence", () => {
    const o = buildOverview(rows, "2026-12-12");
    expect(o.missingClockOut).toBe(1);
    expect(o.clockedInNow).toBe(1);
    expect(o.employeeDays).toBe(4);
  });

  it("status filter", () => {
    expect(filterByStatus(rows, "clocked_in")).toHaveLength(1);
    expect(filterByStatus(rows, "voided")).toHaveLength(1);
    expect(filterByStatus(rows, "completed")).toHaveLength(3);
  });

  it("peak counts distinct people on the clock at once; back-to-back shifts never overlap", () => {
    expect(
      peakConcurrent([
        [0, 10],
        [5, 15],
        [10, 20],
      ]),
    ).toBe(2);
    expect(
      peakConcurrent([
        [0, 10],
        [10, 20],
      ]),
    ).toBe(1);
  });

  it("day detail groups by employee, totals match, excludes voided", () => {
    const d = dayDetail("2026-12-10", rows, Date.parse("2026-12-12T00:00:00Z"));
    expect(d.employees.map((e) => e.name)).toEqual(["Ann", "Bo"]);
    expect(d.workedSeconds).toBe(2 * 5.5 * 3600);
    expect(d.peakOnClock).toBe(2);
    expect(d.sessions).toBe(2);
  });

  it("hourly timeline uses the location's local hours", () => {
    // 15:00Z = 9:00 AM CST; 21:00Z = 3:00 PM CST.
    const t = hourlyTimeline(
      "2026-12-10",
      rows,
      TZ,
      Date.parse("2026-12-12T00:00:00Z"),
    );
    expect(t[8].people).toBe(0);
    expect(t[9].people).toBe(1);
    expect(t[11].people).toBe(2); // Bo clocks in 11:00 local
    expect(t[14].people).toBe(2);
    expect(t[15].people).toBe(1);
  });

  it("month calendar is Monday-first and marks a day without records as no attendance (people 0)", () => {
    const cal = calendarCells("2026-12-15", rows, "2026-12-12");
    expect(cal[0].date).toBe("2026-11-30");
    expect(cal.length % 7).toBe(0);
    expect(cal.find((c) => c.date === "2026-12-20")?.people).toBe(0);
    expect(cal.find((c) => c.date === "2026-12-10")?.people).toBe(2);
  });

  it("an employee with several shifts one day counts once for the day", () => {
    const multi = [
      row({
        id: "m1",
        clockInAt: "2026-12-10T14:00:00Z",
        clockOutAt: "2026-12-10T16:00:00Z",
        grossElapsedSeconds: 7200,
        totalBreakSeconds: 0,
        netPayableSeconds: 7200,
      }),
      row({
        id: "m2",
        clockInAt: "2026-12-10T20:00:00Z",
        clockOutAt: "2026-12-10T23:00:00Z",
        grossElapsedSeconds: 10800,
        totalBreakSeconds: 0,
        netPayableSeconds: 10800,
      }),
    ];
    const o = buildOverview(multi, "2026-12-12");
    expect(o.employeeDays).toBe(1);
    expect(o.sessions).toBe(2);
    expect(summarizeEmployees(multi, "2026-12-12")[0].days).toBe(1);
  });
});
