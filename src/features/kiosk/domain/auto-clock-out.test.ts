import { describe, expect, it } from "vitest";
import {
  copyDay,
  emptySchedule,
  formatWallTime,
  hasAnyFallback,
  normalizeSchedule,
  reasonText,
  scheduleEquals,
  validateSchedule,
  verdictLabel,
  weekdayName,
  type ScheduleDay,
} from "./auto-clock-out";

const week = (): ScheduleDay[] =>
  emptySchedule().map((d) =>
    d.weekday === 1 ? { ...d, fallback: "22:30", deadline: "23:15" } : d,
  );

describe("schedule editing helpers", () => {
  it("always has seven weekdays, Monday first, default deadline 23:59", () => {
    const s = emptySchedule();
    expect(s.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(s.every((d) => d.fallback === null && d.deadline === "23:59")).toBe(
      true,
    );
    expect(weekdayName(1)).toBe("Monday");
    expect(weekdayName(7)).toBe("Sunday");
  });

  it("normalizes partial or unordered server rows to seven ordered days", () => {
    const rows = normalizeSchedule([
      { weekday: 5, fallback: "21:00", deadline: "23:00" },
    ]);
    expect(rows).toHaveLength(7);
    expect(rows[4]).toEqual({
      weekday: 5,
      fallback: "21:00",
      deadline: "23:00",
    });
    expect(rows[0].fallback).toBeNull();
  });

  it("copies only the two times, only to chosen days, never onto itself", () => {
    const out = copyDay(week(), 1, [3, 4, 1]);
    expect(out.find((d) => d.weekday === 3)).toEqual({
      weekday: 3,
      fallback: "22:30",
      deadline: "23:15",
    });
    expect(out.find((d) => d.weekday === 4)?.fallback).toBe("22:30");
    expect(out.find((d) => d.weekday === 2)?.fallback).toBeNull();
    expect(out.find((d) => d.weekday === 1)).toEqual(week()[0]);
  });

  it("copying a day with no fallback clears the target (still just two times)", () => {
    const base = week().map((d) =>
      d.weekday === 2 ? { ...d, fallback: "20:00" } : d,
    );
    const out = copyDay(base, 3, [2]);
    expect(out.find((d) => d.weekday === 2)).toEqual({
      weekday: 2,
      fallback: null,
      deadline: "23:59",
    });
  });

  it("does not mutate its input", () => {
    const base = week();
    const snapshot = JSON.stringify(base);
    copyDay(base, 1, [2, 3]);
    expect(JSON.stringify(base)).toBe(snapshot);
  });

  it("validates the recorded time against the check time on the same day", () => {
    expect(validateSchedule(week())).toEqual({});
    const bad = week().map((d) =>
      d.weekday === 2 ? { ...d, fallback: "23:59", deadline: "23:00" } : d,
    );
    expect(validateSchedule(bad)[2]?.fallback).toMatch(/later than/);
    // Equal times are allowed.
    const equal = week().map((d) =>
      d.weekday === 2 ? { ...d, fallback: "23:00", deadline: "23:00" } : d,
    );
    expect(validateSchedule(equal)).toEqual({});
  });

  it("rejects malformed times", () => {
    const bad = week().map((d) =>
      d.weekday === 3 ? { ...d, deadline: "" } : d,
    );
    expect(validateSchedule(bad)[3]?.deadline).toBeTruthy();
    const bad2 = week().map((d) =>
      d.weekday === 3 ? { ...d, fallback: "25:00" } : d,
    );
    expect(validateSchedule(bad2)[3]?.fallback).toBeTruthy();
  });

  it("detects changes and whether any day records a time", () => {
    expect(scheduleEquals(week(), week())).toBe(true);
    expect(scheduleEquals(week(), emptySchedule())).toBe(false);
    expect(hasAnyFallback(emptySchedule())).toBe(false);
    expect(hasAnyFallback(week())).toBe(true);
  });

  it("formats wall-clock times", () => {
    expect(formatWallTime("00:05")).toBe("12:05 AM");
    expect(formatWallTime("12:00")).toBe("12:00 PM");
    expect(formatWallTime("23:59")).toBe("11:59 PM");
    expect(formatWallTime(null)).toBe("—");
  });
});

describe("explanations", () => {
  it("explains every engine reason and falls back safely", () => {
    for (const code of [
      "OPEN_BREAK",
      "BREAK_AFTER_FALLBACK",
      "FALLBACK_BEFORE_CLOCK_IN",
      "IMPLAUSIBLE_DURATION",
      "STALE_BEYOND_CATCHUP",
      "PERIOD_FROZEN",
      "INVALID_SCHEDULE",
      "ENGINE_ERROR",
    ])
      expect(reasonText(code).length).toBeGreaterThan(10);
    expect(reasonText("SOMETHING_NEW")).toMatch(/needs a person/);
    expect(reasonText(null)).toBe("");
  });

  it("labels preview verdicts as projections and honors already-routed rows", () => {
    expect(verdictLabel("close", null)).toBe("Would be closed");
    expect(verdictLabel("exception", null)).toBe("Would be sent to review");
    expect(verdictLabel("skip", null)).toBe("Would be left alone");
    expect(verdictLabel("close", "closed")).toBe(
      "Already closed automatically",
    );
    expect(verdictLabel("exception", "exception")).toBe(
      "Already sent to review",
    );
  });
});
