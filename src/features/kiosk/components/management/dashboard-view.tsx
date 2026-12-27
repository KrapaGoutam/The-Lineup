"use client";

import * as React from "react";
import {
  OVERDUE_AFTER_HOURS,
  computeDashboard,
  resolvePeriod,
  type PeriodSelection,
} from "../../domain/management-attendance";
import { hours } from "./local-time";
import { PeriodPicker } from "./period-picker";
import type { AttendanceViewProps } from "./types";

function Metric({
  label,
  value,
  note,
  scope,
}: {
  label: string;
  value: string;
  note?: string;
  scope: "Now" | "Period";
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#141416] p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-[#aaa7a1]">{label}</h3>
        <span className="rounded-full border border-white/15 px-2 py-0.5 text-[11px] text-[#aaa7a1]">
          {scope === "Now" ? "Right now" : "Selected period"}
        </span>
      </div>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p>
      {note && <p className="mt-1 text-xs text-[#aaa7a1]">{note}</p>}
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

  return (
    <section aria-labelledby="dash-h" className="flex flex-col gap-4">
      <h2 id="dash-h" className="text-xl font-semibold">
        Dashboard
      </h2>
      <PeriodPicker
        idPrefix="dash"
        value={selection}
        today={today}
        onChange={setSelection}
      />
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
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              scope="Now"
              label="Currently Working"
              value={String(metrics.now.currentlyWorking)}
            />
            <Metric
              scope="Now"
              label="On Break"
              value={String(metrics.now.onBreak)}
            />
            <Metric
              scope="Now"
              label="Total Clocked In"
              value={String(metrics.now.totalClockedIn)}
            />
            <Metric
              scope="Now"
              label="Live Working Hours"
              value={hours(metrics.now.liveWorkingSeconds)}
              note="Time on the clock so far, breaks removed"
            />
            <Metric
              scope="Period"
              label="Employees Worked"
              value={String(metrics.period.employeesWorked)}
              note="Different people with at least one shift"
            />
            <Metric
              scope="Period"
              label="Completed Hours"
              value={hours(metrics.period.completedPayableSeconds)}
              note={`Payable. Actual worked ${hours(metrics.period.completedWorkedSeconds)}${
                metrics.period.shiftsNeedingBreakReview > 0
                  ? ` · ${metrics.period.shiftsNeedingBreakReview} shift${metrics.period.shiftsNeedingBreakReview === 1 ? "" : "s"} with unclassified breaks are not yet counted as payable`
                  : ""
              }`}
            />
            <Metric
              scope="Now"
              label="Missing Clock-Outs"
              value={String(metrics.now.missingClockOuts)}
              note={`Open ${OVERDUE_AFTER_HOURS}+ hours from an earlier day`}
            />
            <Metric
              scope="Period"
              label="Automatic Clock-Outs"
              value={
                metrics.period.automaticClockOutsEnabled ||
                metrics.period.automaticClockOuts > 0
                  ? String(metrics.period.automaticClockOuts)
                  : "Off"
              }
              note={automaticNote(metrics.period)}
            />
          </div>
          <p className="text-xs text-[#aaa7a1]">
            “Right now” figures describe the moment shown (
            {new Date(data!.now).toLocaleTimeString("en-US", {
              timeZone: data!.timeZone,
              hour: "numeric",
              minute: "2-digit",
            })}
            ) and do not change with the period.
          </p>
        </>
      )}
    </section>
  );
}
