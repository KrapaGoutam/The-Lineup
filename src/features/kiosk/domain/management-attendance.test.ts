import { describe, expect, it } from "vitest";
import {
  autoClockOutLabel,
  clockOutCandidates,
  computeDashboard,
  csvField,
  employeeSummaries,
  isOverdue,
  monthGrid,
  resolvePeriod,
  summarizeDay,
  timelineForDate,
  workedSeconds,
  type ManagedSession,
} from "./management-attendance";

const TZ = "America/Chicago";
let seq = 0;

function session(over: Partial<ManagedSession> = {}): ManagedSession {
  seq += 1;
  return {
    id: `s${seq}`,
    profileId: "p1",
    name: "Alice",
    serviceDate: "2026-12-10",
    status: "completed",
    clockInAt: "2026-12-10T15:00:00Z",
    clockOutAt: "2026-12-10T23:00:00Z",
    grossSeconds: 28800,
    breakSeconds: 0,
    paidBreakSeconds: 0,
    unpaidBreakSeconds: 0,
    unclassifiedBreakSeconds: 0,
    openBreakCount: 0,
    netPayableSeconds: 28800,
    version: 1,
    correctionCount: 0,
    payrollFrozen: false,
    breaks: [],
    ...over,
  };
}

const NOW = Date.parse("2026-12-11T18:00:00Z");
const TODAY = "2026-12-11";

describe("resolvePeriod", () => {
  it("resolves relative periods from the workspace date (weeks start Monday)", () => {
    // 2026-12-13 is a Sunday: this week is Dec 7-13, last week Nov 30-Dec 6.
    expect(resolvePeriod({ type: "today" }, "2026-12-13")).toMatchObject({
      start: "2026-12-13",
      end: "2026-12-13",
    });
    expect(resolvePeriod({ type: "yesterday" }, "2026-12-13")).toMatchObject({
      start: "2026-12-12",
    });
    expect(resolvePeriod({ type: "this_week" }, "2026-12-13")).toMatchObject({
      start: "2026-12-07",
      end: "2026-12-13",
    });
    expect(resolvePeriod({ type: "last_week" }, "2026-12-13")).toMatchObject({
      start: "2026-11-30",
      end: "2026-12-06",
    });
    // A Monday starts its own week.
    expect(resolvePeriod({ type: "this_week" }, "2026-12-14")).toMatchObject({
      start: "2026-12-14",
      end: "2026-12-20",
    });
  });

  it("handles month and year transitions and leap years", () => {
    expect(resolvePeriod({ type: "last_month" }, "2027-01-15")).toMatchObject({
      start: "2026-12-01",
      end: "2026-12-31",
    });
    expect(resolvePeriod({ type: "this_month" }, "2028-02-10")).toMatchObject({
      start: "2028-02-01",
      end: "2028-02-29",
    });
    expect(resolvePeriod({ type: "last_month" }, "2027-03-01")).toMatchObject({
      start: "2027-02-01",
      end: "2027-02-28",
    });
    expect(
      resolvePeriod({ type: "month", year: 2026, month: 11 }, TODAY),
    ).toMatchObject({
      start: "2026-11-01",
      end: "2026-11-30",
      label: "November 2026",
    });
    expect(resolvePeriod({ type: "last_week" }, "2027-01-01")).toMatchObject({
      start: "2026-12-21",
      end: "2026-12-27",
    });
  });

  it("validates custom ranges inclusively and rejects bad input", () => {
    expect(
      resolvePeriod(
        { type: "custom", start: "2026-12-01", end: "2026-12-01" },
        TODAY,
      ),
    ).toMatchObject({ start: "2026-12-01", end: "2026-12-01" });
    expect(
      resolvePeriod(
        { type: "custom", start: "2026-12-05", end: "2026-12-01" },
        TODAY,
      ),
    ).toBeNull();
    expect(
      resolvePeriod(
        { type: "custom", start: "2026-02-30", end: "2026-03-01" },
        TODAY,
      ),
    ).toBeNull();
    expect(
      resolvePeriod(
        { type: "custom", start: "2025-01-01", end: "2026-01-03" },
        TODAY,
      ),
    ).toBeNull();
    expect(
      resolvePeriod({ type: "month", year: 2026, month: 13 }, TODAY),
    ).toBeNull();
  });
});

describe("overdue rule", () => {
  const open = session({
    status: "active",
    clockOutAt: null,
    serviceDate: "2026-12-10",
    clockInAt: "2026-12-10T15:00:00Z",
  });
  it("flags a previous-date shift open more than 16 hours", () => {
    expect(isOverdue(open, NOW, TODAY)).toBe(true);
  });
  it("does not flag a legitimate overnight shift", () => {
    const night = session({
      status: "active",
      clockOutAt: null,
      serviceDate: "2026-12-10",
      clockInAt: "2026-12-11T03:00:00Z",
    });
    expect(isOverdue(night, Date.parse("2026-12-11T13:00:00Z"), TODAY)).toBe(
      false,
    );
  });
  it("does not flag a same-date shift however long it has been open", () => {
    const same = session({
      status: "active",
      clockOutAt: null,
      serviceDate: TODAY,
      clockInAt: "2026-12-11T00:00:30Z",
    });
    expect(isOverdue(same, NOW, TODAY)).toBe(false);
  });
  it("uses exactly 16 hours as the boundary", () => {
    const edge = session({
      status: "active",
      clockOutAt: null,
      serviceDate: "2026-12-10",
      clockInAt: "2026-12-10T22:00:00Z",
    });
    expect(isOverdue(edge, Date.parse("2026-12-11T14:00:00Z"), TODAY)).toBe(
      false,
    );
    expect(isOverdue(edge, Date.parse("2026-12-11T14:00:01Z"), TODAY)).toBe(
      true,
    );
  });
});

describe("dashboard metrics", () => {
  const sessions = [
    session({
      profileId: "a",
      name: "A",
      serviceDate: TODAY,
      status: "active",
      clockOutAt: null,
      clockInAt: "2026-12-11T15:00:00Z",
      netPayableSeconds: null,
      grossSeconds: null,
    }),
    session({
      profileId: "b",
      name: "B",
      serviceDate: TODAY,
      status: "on_break",
      clockOutAt: null,
      clockInAt: "2026-12-11T14:00:00Z",
      netPayableSeconds: null,
      grossSeconds: null,
      breaks: [
        {
          id: 1,
          start: "2026-12-11T17:30:00Z",
          end: null,
          seconds: null,
          classification: "unclassified",
        },
      ],
    }),
    session({
      profileId: "c",
      name: "C",
      serviceDate: "2026-12-10",
      status: "active",
      clockOutAt: null,
      clockInAt: "2026-12-10T15:00:00Z",
      netPayableSeconds: null,
      grossSeconds: null,
    }),
    session({ profileId: "a", name: "A", serviceDate: "2026-12-10" }),
    session({
      profileId: "d",
      name: "D",
      serviceDate: "2026-12-10",
      netPayableSeconds: null,
      unclassifiedBreakSeconds: 600,
      breakSeconds: 600,
      breaks: [
        {
          id: 2,
          start: "2026-12-10T19:00:00Z",
          end: "2026-12-10T19:10:00Z",
          seconds: 600,
          classification: "unclassified",
        },
      ],
    }),
    session({
      profileId: "e",
      name: "E",
      serviceDate: "2026-12-10",
      status: "voided",
      netPayableSeconds: 28800,
    }),
    session({
      profileId: "f",
      name: "F",
      serviceDate: "2026-12-10",
      status: "auto_clocked_out",
      netPayableSeconds: 3600,
      grossSeconds: 3600,
      clockOutAt: "2026-12-10T16:00:00Z",
    }),
  ];

  it("separates 'now' figures from the selected period", () => {
    const m = computeDashboard(
      sessions,
      { start: "2026-12-10", end: "2026-12-10" },
      NOW,
      TODAY,
    );
    expect(m.now).toMatchObject({
      currentlyWorking: 2,
      onBreak: 1,
      totalClockedIn: 3,
      missingClockOuts: 1,
    });
    expect(m.period.employeesWorked).toBe(4); // a, c, d, f (voided e excluded); b/a today not in range
  });

  it("counts unique employees across multiple shifts", () => {
    const twice = [
      session({ profileId: "z" }),
      session({
        profileId: "z",
        clockInAt: "2026-12-10T01:00:00Z",
        clockOutAt: "2026-12-10T02:00:00Z",
      }),
    ];
    expect(
      computeDashboard(
        twice,
        { start: "2026-12-10", end: "2026-12-10" },
        NOW,
        TODAY,
      ).period.employeesWorked,
    ).toBe(1);
  });

  it("keeps payable and actual hours distinct and flags unclassified breaks", () => {
    const m = computeDashboard(
      sessions,
      { start: "2026-12-10", end: "2026-12-10" },
      NOW,
      TODAY,
    ).period;
    // Completed in range: a (8h payable), d (needs review), f (1h payable). voided excluded, open excluded.
    expect(m.completedShifts).toBe(3);
    expect(m.completedPayableSeconds).toBe(28800 + 3600);
    expect(m.shiftsNeedingBreakReview).toBe(1);
    // Actual worked time for d = 8h minus its 10 minute break.
    expect(m.completedWorkedSeconds).toBe(28800 + (28800 - 600) + 3600);
  });

  it("reports automatic clock-outs from persisted status only", () => {
    const m = computeDashboard(
      sessions,
      { start: "2026-12-10", end: "2026-12-10" },
      NOW,
      TODAY,
    ).period;
    expect(m.automaticClockOuts).toBe(1);
    expect(m.automaticClockOutsEnabled).toBe(false);
  });

  it("counts persisted automatic clock-outs even after review, and separates the waiting ones", () => {
    const auto = [
      session({
        status: "auto_clocked_out",
        autoClosed: true,
        autoReview: "open",
      }),
      // A confirmed one is payroll-trusted "completed" but is still an automatic clock-out.
      session({
        status: "completed",
        autoClosed: true,
        autoReview: "confirmed",
      }),
      session({ status: "completed" }),
      session({ status: "voided", autoClosed: true, autoReview: "open" }),
    ];
    const p = computeDashboard(
      auto,
      { start: "2026-12-10", end: "2026-12-10" },
      NOW,
      TODAY,
      true,
    ).period;
    expect(p.automaticClockOuts).toBe(2);
    expect(p.automaticClockOutsAwaitingReview).toBe(1);
    expect(p.automaticClockOutsEnabled).toBe(true);
  });

  it("keeps showing history after the workspace turns automation off", () => {
    const p = computeDashboard(
      [
        session({
          status: "completed",
          autoClosed: true,
          autoReview: "confirmed",
        }),
      ],
      { start: "2026-12-10", end: "2026-12-10" },
      NOW,
      TODAY,
      false,
    ).period;
    expect(p.automaticClockOuts).toBe(1);
    expect(p.automaticClockOutsEnabled).toBe(false);
  });

  it("live working time removes the running break", () => {
    const b = sessions[1];
    // On the clock since 14:00Z, break since 17:30Z, now 18:00Z => 4h elapsed - 30m break.
    expect(workedSeconds(b, NOW)).toBe(4 * 3600 - 1800);
    expect(
      computeDashboard([b], { start: TODAY, end: TODAY }, NOW, TODAY).now
        .liveWorkingSeconds,
    ).toBe(4 * 3600 - 1800);
  });
});

describe("calendar", () => {
  it("builds Monday-first month grids and flags out-of-month days", () => {
    const grid = monthGrid(2026, 12); // Dec 1 2026 is a Tuesday
    expect(grid[0][0]).toEqual({ date: "2026-11-30", inMonth: false });
    expect(grid[0][1]).toEqual({ date: "2026-12-01", inMonth: true });
    expect(grid.every((w) => w.length === 7)).toBe(true);
    expect(grid[grid.length - 1][6].date).toBe("2027-01-03");
    expect(monthGrid(2028, 2)[0][0].date).toBe("2028-01-31");
  });

  it("derives one status per day with the right priority", () => {
    const done = session({ serviceDate: "2026-12-09" });
    const review = session({
      serviceDate: "2026-12-08",
      netPayableSeconds: null,
    });
    const stuck = session({
      serviceDate: "2026-12-10",
      status: "active",
      clockOutAt: null,
      netPayableSeconds: null,
      grossSeconds: null,
    });
    const live = session({
      serviceDate: TODAY,
      status: "active",
      clockOutAt: null,
      clockInAt: "2026-12-11T16:00:00Z",
      netPayableSeconds: null,
      grossSeconds: null,
    });
    const all = [done, review, stuck, live];
    expect(summarizeDay(all, "2026-12-09", NOW, TODAY).status).toBe("complete");
    expect(summarizeDay(all, "2026-12-08", NOW, TODAY).status).toBe(
      "break_review",
    );
    expect(summarizeDay(all, "2026-12-10", NOW, TODAY).status).toBe(
      "needs_clock_out",
    );
    expect(summarizeDay(all, TODAY, NOW, TODAY).status).toBe("in_progress");
    expect(summarizeDay(all, "2026-12-01", NOW, TODAY).status).toBe("none");
  });

  it("popup mini-dashboard, calendar cell and report agree for the same day", () => {
    const rows = [
      session({ profileId: "a", name: "A" }),
      session({
        profileId: "a",
        name: "A",
        clockInAt: "2026-12-10T01:00:00Z",
        clockOutAt: "2026-12-10T03:00:00Z",
        netPayableSeconds: 7200,
        grossSeconds: 7200,
      }),
      session({ profileId: "b", name: "B" }),
    ];
    const day = summarizeDay(rows, "2026-12-10", NOW, TODAY);
    const m = computeDashboard(
      rows,
      { start: "2026-12-10", end: "2026-12-10" },
      NOW,
      TODAY,
    ).period;
    const people = employeeSummaries(
      rows,
      { start: "2026-12-10", end: "2026-12-10" },
      NOW,
    );
    expect(day.employees).toBe(m.employeesWorked);
    expect(day.payableSeconds).toBe(m.completedPayableSeconds);
    expect(people.reduce((n, p) => n + p.payableSeconds, 0)).toBe(
      day.payableSeconds,
    );
    expect(people.find((p) => p.name === "A")?.shifts).toBe(2);
  });
});

describe("hourly timeline", () => {
  it("shows an overnight shift on both calendar days at its real times", () => {
    // 9 PM CST on Dec 10 to 3 AM CST on Dec 11.
    const night = session({
      serviceDate: "2026-12-10",
      clockInAt: "2026-12-11T03:00:00Z",
      clockOutAt: "2026-12-11T09:00:00Z",
    });
    const d1 = timelineForDate([night], "2026-12-10", TZ, NOW);
    const d2 = timelineForDate([night], "2026-12-11", TZ, NOW);
    expect(d1.employees[0].bars[0]).toMatchObject({
      continuesAfter: true,
      continuesBefore: false,
    });
    expect(d2.employees[0].bars[0]).toMatchObject({
      continuesBefore: true,
      continuesAfter: false,
    });
    expect(d1.employees[0].workedSeconds + d2.employees[0].workedSeconds).toBe(
      6 * 3600,
    );
    // Totals still follow the service date: the shift belongs to Dec 10 only.
    expect(summarizeDay([night], "2026-12-10", NOW, TODAY).sessionCount).toBe(
      1,
    );
    expect(summarizeDay([night], "2026-12-11", NOW, TODAY).sessionCount).toBe(
      0,
    );
  });

  it("removes breaks and never double-counts overlapping intervals", () => {
    const s = session({
      clockInAt: "2026-12-10T15:00:00Z",
      clockOutAt: "2026-12-10T23:00:00Z",
      breaks: [
        {
          id: 1,
          start: "2026-12-10T19:00:00Z",
          end: "2026-12-10T19:30:00Z",
          seconds: 1800,
          classification: "unpaid",
        },
      ],
    });
    const overlapping = session({
      id: "dup",
      clockInAt: "2026-12-10T22:00:00Z",
      clockOutAt: "2026-12-11T00:00:00Z",
    });
    const t = timelineForDate([s, overlapping], "2026-12-10", TZ, NOW)
      .employees[0];
    // 15:00-23:00 minus 30m break, plus the extra 23:00-24:00 beyond the first shift.
    expect(t.workedSeconds).toBe(8 * 3600 - 1800 + 3600);
  });

  it("uses the real length of DST days", () => {
    const spring = timelineForDate([], "2027-03-14", TZ, NOW);
    expect((spring.dayEndMs - spring.dayStartMs) / 3_600_000).toBe(23);
    const fall = timelineForDate([], "2026-11-01", TZ, NOW);
    expect((fall.dayEndMs - fall.dayStartMs) / 3_600_000).toBe(25);
    const normal = timelineForDate([], "2026-12-10", TZ, NOW);
    expect((normal.dayEndMs - normal.dayStartMs) / 3_600_000).toBe(24);
  });

  it("ends an open shift at the current time and excludes voided shifts", () => {
    const open = session({
      status: "active",
      clockOutAt: null,
      serviceDate: TODAY,
      clockInAt: "2026-12-11T16:00:00Z",
      netPayableSeconds: null,
      grossSeconds: null,
    });
    const voided = session({ status: "voided" });
    const t = timelineForDate([open, voided], TODAY, TZ, NOW);
    expect(t.employees).toHaveLength(1);
    expect(t.employees[0].bars[0]).toMatchObject({ open: true, endMs: NOW });
  });
});

describe("clock-out candidates", () => {
  it("separates overdue shifts from those All Clock Out may close", () => {
    const fine = session({
      status: "active",
      clockOutAt: null,
      serviceDate: TODAY,
      clockInAt: "2026-12-11T15:00:00Z",
      name: "B",
    });
    const stuck = session({
      status: "on_break",
      clockOutAt: null,
      serviceDate: "2026-12-10",
      clockInAt: "2026-12-10T15:00:00Z",
      name: "A",
    });
    const done = session();
    const c = clockOutCandidates([fine, stuck, done], NOW, TODAY);
    expect(c.eligible.map((s) => s.id)).toEqual([fine.id]);
    expect(c.overdue.map((s) => s.id)).toEqual([stuck.id]);
  });
});

describe("csvField", () => {
  it("quotes separators and neutralises spreadsheet formulas", () => {
    expect(csvField('Smith, "Al"')).toBe('"Smith, ""Al"""');
    expect(csvField("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvField("-5")).toBe("'-5");
    expect(csvField(-5)).toBe("-5");
    expect(csvField("plain")).toBe("plain");
  });
});

describe("autoClockOutLabel", () => {
  it("is shared wording for CSV and print and distinguishes review state", () => {
    expect(autoClockOutLabel(session())).toBeNull();
    expect(
      autoClockOutLabel(
        session({ status: "auto_clocked_out", autoReview: "open" }),
      ),
    ).toBe("Auto clock-out (needs review)");
    expect(
      autoClockOutLabel(
        session({
          status: "completed",
          autoClosed: true,
          autoReview: "confirmed",
        }),
      ),
    ).toBe("Auto clock-out (reviewed)");
    expect(autoClockOutLabel(session({ status: "auto_clocked_out" }))).toBe(
      "Auto clock-out",
    );
  });
});
