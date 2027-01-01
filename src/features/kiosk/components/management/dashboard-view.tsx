"use client";

import * as React from "react";
import {
  OVERDUE_AFTER_HOURS,
  isOpen,
  computeDashboard,
  resolvePeriod,
  type PeriodSelection,
} from "../../domain/management-attendance";
import { clock, hours } from "./local-time";
import { PeriodPicker } from "./period-picker";
import type { AttendanceViewProps } from "./types";

function Metric({
  label,
  value,
  note,
  nowBadge,
}: {
  label: string;
  value: string;
  note?: string;
  /** Right-now figure shown in the selected-period group (not period-based). */
  nowBadge?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#f6f3ed]">{label}</h3>
        {nowBadge && (
          <span className="rounded-full border border-white/15 px-2 py-0.5 text-[11px] text-[#aaa7a1]">
            Right now
          </span>
        )}
      </div>
      <p className="mt-1 font-mono text-3xl font-semibold tabular-nums">
        {value}
      </p>
      {note && <p className="text-xs text-[#aaa7a1]">{note}</p>}
    </div>
  );
}

function Group({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold tracking-wider text-[#aaa7a1] uppercase">
        {label}
      </p>
      <div className="grid divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-[#141416] sm:grid-cols-2 lg:grid-cols-4 sm:[&>*]:border-white/10 lg:[&>*:not(:first-child)]:border-l sm:[&>*:nth-child(even)]:border-l lg:[&>*:nth-child(even)]:border-l sm:[&>*:nth-child(n+3)]:border-t lg:[&>*:nth-child(n+3)]:border-t-0">
        {children}
      </div>
    </div>
  );
}

function automaticNote(p: {
  automaticClockOuts: number;
  automaticClockOutsAwaitingReview: number;
  automaticClockOutsEnabled: boolean;
}): string | undefined {
  const waiting = p.automaticClockOutsAwaitingReview;
  const base = waiting > 0 ? `${waiting} awaiting review. ` : "";
  if (!p.automaticClockOutsEnabled)
    return p.automaticClockOuts > 0
      ? `${base}Automatic clock-out is now turned off for this workspace.`
      : "Automatic clock-out is turned off for this workspace";
  return waiting > 0
    ? `${base}Review them in Automatic Clock-Out Review.`
    : "Shifts closed at the recorded time. Nothing waiting for review.";
}

export function DashboardView({ att }: AttendanceViewProps) {
  const [selection, setSelection] = React.useState<PeriodSelection>({
    type: "today",
  });
  const today = att.clock?.today;
  const period = today ? resolvePeriod(selection, today) : null;

  const { request } = att;
  React.useEffect(() => {
    if (period) request({ from: period.start, to: period.end });
  }, [period?.start, period?.end, request]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!today) return <p role="status">Loading attendance…</p>;
  const data = att.current;
  const metrics =
    data && period
      ? computeDashboard(
          data.sessions,
          period,
          Date.parse(data.now),
          data.today,
          data.autoEnabled,
        )
      : null;

  const onTheClock = data
    ? data.sessions
        .filter(isOpen)
        .sort((a, b) => Date.parse(a.clockInAt) - Date.parse(b.clockInAt))
    : [];

  return (
    <section aria-labelledby="dash-h" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="dash-h" className="text-xl font-semibold">
          Dashboard
        </h2>
        <PeriodPicker
          idPrefix="dash"
          value={selection}
          today={today}
          onChange={setSelection}
        />
      </div>
      {!metrics ? (
        <p role="status">Loading attendance…</p>
      ) : (
        <>
          {data?.truncated && (
            <p role="alert" className="text-sm text-amber-300">
              This period has more records than can be shown. Choose a shorter
              period.
            </p>
          )}
          <Group label="Right now">
            <Metric
              label="Currently Working"
              value={String(metrics.now.currentlyWorking)}
              note="Right now"
            />
            <Metric
              label="On Break"
              value={String(metrics.now.onBreak)}
              note="Right now"
            />
            <Metric
              label="Total Clocked In"
              value={String(metrics.now.totalClockedIn)}
              note="Right now"
            />
            <Metric
              label="Live Working Hours"
              value={hours(metrics.now.liveWorkingSeconds)}
              note="Time on the clock so far, breaks removed"
            />
          </Group>
          <Group label={`Selected period · ${period?.label ?? ""}`}>
            <Metric
              label="Employees Worked"
              value={String(metrics.period.employeesWorked)}
              note="Different people with at least one shift"
            />
            <Metric
              label="Completed Hours"
              value={hours(metrics.period.completedPayableSeconds)}
              note={`Payable. Actual worked ${hours(metrics.period.completedWorkedSeconds)}${
                metrics.period.shiftsNeedingBreakReview > 0
                  ? ` · ${metrics.period.shiftsNeedingBreakReview} shift${metrics.period.shiftsNeedingBreakReview === 1 ? "" : "s"} with unclassified breaks are not yet counted as payable`
                  : ""
              }`}
            />
            <Metric
              nowBadge
              label="Missing Clock-Outs"
              value={String(metrics.now.missingClockOuts)}
              note={`Open ${OVERDUE_AFTER_HOURS}+ hours from an earlier day`}
            />
            <Metric
              label="Automatic Clock-Outs"
              value={
                metrics.period.automaticClockOutsEnabled ||
                metrics.period.automaticClockOuts > 0
                  ? String(metrics.period.automaticClockOuts)
                  : "Off"
              }
              note={automaticNote(metrics.period)}
            />
          </Group>
          <p className="text-xs text-[#aaa7a1]">
            “Right now” figures describe the moment shown (
            {new Date(data!.now).toLocaleTimeString("en-US", {
              timeZone: data!.timeZone,
              hour: "numeric",
              minute: "2-digit",
            })}
            ) and do not change with the period.
          </p>
          <section
            aria-labelledby="on-clock-h"
            className="overflow-hidden rounded-2xl border border-white/10 bg-[#141416]"
          >
            <h4
              id="on-clock-h"
              className="border-b border-white/10 px-4 py-3 text-base font-semibold"
            >
              On the clock
            </h4>
            {onTheClock.length === 0 ? (
              <p className="px-4 py-5 text-sm text-[#aaa7a1]">
                Nobody is clocked in right now.
              </p>
            ) : (
              <ul className="divide-y divide-white/10">
                {onTheClock.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="font-semibold">{row.name}</span>
                    <span className="flex items-center gap-3 text-sm">
                      <span className="font-mono text-[#aaa7a1]">
                        since {clock(row.clockInAt, data!.timeZone)}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          row.status === "on_break"
                            ? "border-amber-400/40 text-amber-300"
                            : "border-emerald-400/40 text-emerald-300"
                        }`}
                      >
                        {row.status === "on_break" ? "On break" : "Clocked in"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}
