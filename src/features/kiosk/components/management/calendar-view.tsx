"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  monthGrid,
  sessionsOnDate,
  summarizeDay,
  weekDays,
} from "../../domain/management-attendance";
import { addDays } from "@/features/schedules/domain/shift-planning";
import { DAY_STATUS_STYLE, StatusLegend } from "./badges";
import { hours, weekdayLabel } from "./local-time";
import { SessionRecord } from "./session-record";
import type { AttendanceViewProps, SessionActions } from "./types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CalendarView({
  att,
  actions,
}: AttendanceViewProps & { actions: SessionActions }) {
  const today = att.clock?.today;
  const [mode, setMode] = React.useState<"month" | "week">("month");
  const [anchor, setAnchor] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const focus = anchor ?? today ?? null;

  const range = React.useMemo(() => {
    if (!focus) return null;
    if (mode === "week") {
      const days = weekDays(focus);
      return { from: days[0], to: days[6], days };
    }
    const [y, m] = focus.split("-").map(Number);
    const weeks = monthGrid(y, m);
    return {
      from: weeks[0][0].date,
      to: weeks[weeks.length - 1][6].date,
      weeks,
    };
  }, [focus, mode]);

  const { request } = att;
  React.useEffect(() => {
    if (range) request({ from: range.from, to: range.to });
  }, [range?.from, range?.to, request]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!today || !focus || !range)
    return <p role="status">Loading attendance…</p>;
  const data = att.current;
  const nowMs = data ? Date.parse(data.now) : 0;

  function shift(direction: -1 | 1) {
    if (!focus) return;
    if (mode === "week") setAnchor(addDays(focus, direction * 7));
    else {
      const [y, m] = focus.split("-").map(Number);
      const next = new Date(Date.UTC(y, m - 1 + direction, 1));
      setAnchor(next.toISOString().slice(0, 10));
    }
  }

  const title =
    mode === "week"
      ? `${range.from} to ${range.to}`
      : new Intl.DateTimeFormat("en-US", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }).format(new Date(`${focus.slice(0, 7)}-01T00:00:00Z`));

  const cell = (date: string, inMonth = true) => {
    const s = data
      ? summarizeDay(data.sessions, date, nowMs, data.today)
      : null;
    const style = DAY_STATUS_STYLE[s?.status ?? "none"];
    return (
      <button
        key={date}
        type="button"
        disabled={!data}
        onClick={() => setSelected(date)}
        aria-label={
          s
            ? `${weekdayLabel(date)}: ${s.employees} people, ${hours(s.payableSeconds)} payable. ${style.label}.`
            : weekdayLabel(date)
        }
        className={`flex min-h-24 flex-col items-start gap-1 rounded-xl border p-2 text-left transition hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#f2a65a] ${
          inMonth
            ? "border-white/10 bg-[#141416]"
            : "border-white/5 bg-[#0f0f11] opacity-60"
        } ${date === today ? "ring-1 ring-[#f2a65a]" : ""}`}
      >
        <span className="flex w-full items-center justify-between text-sm font-medium">
          {date.slice(8)}
          <span
            aria-hidden="true"
            className={`size-2.5 rounded-full ${style.dot}`}
          />
        </span>
        {s && s.sessionCount > 0 && (
          <>
            <span className="text-xs">{s.employees} people</span>
            <span className="text-xs text-[#aaa7a1]">
              {hours(s.payableSeconds)}
            </span>
            {s.status !== "complete" && (
              <span className={`text-[11px] ${style.text}`}>{style.label}</span>
            )}
          </>
        )}
      </button>
    );
  };

  return (
    <section aria-labelledby="cal-h" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="cal-h" className="text-xl font-semibold">
            Calendar
          </h2>
          <div
            role="group"
            aria-label="Calendar view"
            className="flex gap-1 rounded-2xl border border-white/15 p-1"
          >
            {(["month", "week"] as const).map((m) => (
              <Button
                key={m}
                type="button"
                aria-pressed={mode === m}
                variant="ghost"
                className={
                  "min-h-11 rounded-xl px-4 " +
                  (mode === m
                    ? "border border-white/20 bg-white/10 font-semibold text-[#f6f3ed]"
                    : "text-[#aaa7a1] hover:bg-white/5")
                }
                onClick={() => setMode(m)}
              >
                {m === "month" ? "Monthly" : "Weekly"}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="min-h-12 min-w-12 border-white/20 text-[#f6f3ed]"
            aria-label={mode === "week" ? "Previous week" : "Previous month"}
            onClick={() => shift(-1)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <p className="min-w-44 text-center font-medium" aria-live="polite">
            {title}
          </p>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="min-h-12 min-w-12 border-white/20 text-[#f6f3ed]"
            aria-label={mode === "week" ? "Next week" : "Next month"}
            onClick={() => shift(1)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="border-white/20 text-[#f6f3ed] hover:bg-white/10"
            onClick={() => setAnchor(null)}
          >
            Today
          </Button>
        </div>
      </div>
      {!data ? (
        <p role="status">Loading attendance…</p>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-[#141416] p-2 sm:p-3">
          <div
            className="grid grid-cols-7 gap-1.5"
            role="group"
            aria-label={title}
          >
            {WEEKDAYS.map((d) => (
              <div
                key={d}
                className="pb-1 text-center text-xs font-medium text-[#aaa7a1]"
              >
                {d}
              </div>
            ))}
            {"weeks" in range
              ? range
                  .weeks!.flat()
                  .map((c) => (c ? cell(c.date, c.inMonth) : null))
              : range.days.map((d) => cell(d))}
          </div>
          <div className="mt-3 border-t border-white/10 pt-3">
            <StatusLegend />
          </div>
        </div>
      )}
      {selected && data && (
        <DayDialog
          date={selected}
          data={data}
          actions={actions}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}

function DayDialog({
  date,
  data,
  actions,
  onClose,
}: {
  date: string;
  data: NonNullable<AttendanceViewProps["att"]["current"]>;
  actions: SessionActions;
  onClose: () => void;
}) {
  const nowMs = Date.parse(data.now);
  const summary = summarizeDay(data.sessions, date, nowMs, data.today);
  const records = sessionsOnDate(data.sessions, date);
  return (
    <Dialog
      open
      onClose={onClose}
      title={weekdayLabel(date)}
      description="Attendance for this service date"
      className="max-w-3xl"
    >
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[
          ["People worked", String(summary.employees)],
          ["Payable hours", hours(summary.payableSeconds)],
          ["Actual worked", hours(summary.workedSeconds)],
          ["Still clocked in", String(summary.openCount)],
          ["Need clock-out", String(summary.overdueCount)],
          ["Break review", String(summary.reviewCount)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-white/10 p-3">
            <dt className="text-xs text-[#aaa7a1]">{k}</dt>
            <dd className="text-lg font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {records.length === 0 ? (
        <p className="text-sm text-[#aaa7a1]">No attendance on this date.</p>
      ) : (
        <ul
          className="flex max-h-[45vh] flex-col gap-2 overflow-y-auto"
          aria-label="Attendance records"
        >
          {records.map((s) => (
            <SessionRecord
              key={s.id}
              session={s}
              timeZone={data.timeZone}
              nowMs={nowMs}
              today={data.today}
              actions={actions}
            />
          ))}
        </ul>
      )}
    </Dialog>
  );
}
