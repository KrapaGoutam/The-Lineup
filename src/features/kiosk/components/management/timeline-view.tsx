"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays } from "@/features/schedules/domain/shift-planning";
import { formatLocalTime } from "@/features/attendance/domain/native-report";
import { timelineForDate } from "../../domain/management-attendance";
import { duration, weekdayLabel } from "./local-time";
import type { AttendanceViewProps } from "./types";

/**
 * Actual physical working intervals on one real calendar day. Totals elsewhere follow the
 * service date; this view follows the clock, so a night shift appears on both days.
 */
export function TimelineView({ att }: AttendanceViewProps) {
  const today = att.clock?.today;
  const [date, setDate] = React.useState<string | null>(null);
  const day = date ?? today ?? null;
  const { request } = att;
  // Shifts can run up to 48 hours, so the previous days are needed for the overlap.
  React.useEffect(() => {
    if (day) request({ from: addDays(day, -2), to: day });
  }, [day, request]);

  if (!today || !day) return <p role="status">Loading attendance…</p>;
  const data = att.current;
  const timeline = data
    ? timelineForDate(data.sessions, day, data.timeZone, Date.parse(data.now))
    : null;
  const span = timeline ? timeline.dayEndMs - timeline.dayStartMs : 1;
  const pct = (ms: number) =>
    `${(((ms - timeline!.dayStartMs) / span) * 100).toFixed(3)}%`;
  const ticks = timeline
    ? Array.from(
        { length: Math.round(span / 3_600_000) + 1 },
        (_, i) => timeline.dayStartMs + i * 3_600_000,
      )
    : [];

  return (
    <section aria-labelledby="tl-h" className="flex flex-col gap-4">
      <h2 id="tl-h" className="text-xl font-semibold">
        Hourly timeline
      </h2>
      <p className="text-sm text-[#aaa7a1]">
        Real working time on this calendar day. A shift that crosses midnight
        shows on both days; reports count it on the day it started.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="border-white/20 text-[#f6f3ed]"
          aria-label="Previous day"
          onClick={() => setDate(addDays(day, -1))}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <div className="flex flex-col gap-1">
          <Label className="text-[#f6f3ed]" htmlFor="tl-date">
            Date
          </Label>
          <Input
            id="tl-date"
            type="date"
            value={day}
            max={today}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="border-white/20 text-[#f6f3ed]"
          aria-label="Next day"
          disabled={day >= today}
          onClick={() => setDate(addDays(day, 1))}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
        <p className="pb-3 text-sm text-[#aaa7a1]">{weekdayLabel(day)}</p>
      </div>
      {!timeline || !data ? (
        <p role="status">Loading attendance…</p>
      ) : timeline.employees.length === 0 ? (
        <p className="text-sm text-[#aaa7a1]">
          Nobody was on the clock on this day.
        </p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Timeline"
          className="overflow-x-auto rounded-2xl border border-white/10 bg-[#141416] p-3"
        >
          <div className="min-w-[44rem]">
            <div
              className="relative ml-32 h-6 border-b border-white/10 text-[10px] text-[#aaa7a1]"
              aria-hidden="true"
            >
              {ticks.map((t, i) =>
                i % 2 === 0 ? (
                  <span
                    key={t}
                    className="absolute -translate-x-1/2"
                    style={{ left: pct(t) }}
                  >
                    {formatLocalTime(
                      new Date(t).toISOString(),
                      data.timeZone,
                    ).replace(":00", "")}
                  </span>
                ) : null,
              )}
            </div>
            <ul aria-label="Employees on the clock">
              {timeline.employees.map((e) => (
                <li
                  key={e.profileId}
                  className="flex items-center border-b border-white/5 py-1.5"
                >
                  <div className="w-32 shrink-0 pr-2">
                    <p className="truncate text-sm font-medium">{e.name}</p>
                    <p className="text-[11px] text-[#aaa7a1]">
                      {duration(e.workedSeconds)}
                    </p>
                  </div>
                  <div className="relative h-8 flex-1 rounded bg-white/5">
                    {ticks.map((t) => (
                      <span
                        key={t}
                        aria-hidden="true"
                        className="absolute top-0 h-full w-px bg-white/5"
                        style={{ left: pct(t) }}
                      />
                    ))}
                    {e.bars.map((b) => (
                      <span
                        key={b.sessionId}
                        role="img"
                        aria-label={`${e.name} ${formatLocalTime(new Date(b.startMs).toISOString(), data.timeZone)} to ${b.open ? "now" : formatLocalTime(new Date(b.endMs).toISOString(), data.timeZone)}${b.continuesBefore ? ", started the day before" : ""}${b.continuesAfter ? ", continues the next day" : ""}`}
                        className={`absolute top-1 flex h-6 items-center overflow-hidden whitespace-nowrap ${b.open ? "bg-sky-300" : "bg-emerald-300"} ${b.continuesBefore ? "rounded-l-none" : "rounded-l-md"} ${b.continuesAfter ? "rounded-r-none" : "rounded-r-md"}`}
                        style={{
                          left: pct(b.startMs),
                          width: `calc(${pct(b.endMs)} - ${pct(b.startMs)})`,
                        }}
                      >
                        {b.breaks.map((br, i) => (
                          <span
                            key={i}
                            aria-hidden="true"
                            className="absolute top-0 h-full bg-[#141416] bg-[repeating-linear-gradient(45deg,transparent,transparent_3px,rgba(255,255,255,0.15)_3px,rgba(255,255,255,0.15)_6px)]"
                            style={{
                              left: `${(((br.startMs - b.startMs) / (b.endMs - b.startMs)) * 100).toFixed(3)}%`,
                              width: `${(((br.endMs - br.startMs) / (b.endMs - b.startMs)) * 100).toFixed(3)}%`,
                            }}
                          />
                        ))}
                        <span
                          aria-hidden="true"
                          className="relative z-10 truncate px-2 text-[11px] font-bold text-[#0f0e0c]"
                        >
                          {formatLocalTime(
                            new Date(b.startMs).toISOString(),
                            data.timeZone,
                          ).replace(" ", "")}
                          –
                          {b.open
                            ? "now"
                            : formatLocalTime(
                                new Date(b.endMs).toISOString(),
                                data.timeZone,
                              ).replace(" ", "")}
                        </span>
                        {b.continuesBefore && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0.5 text-[10px]"
                          >
                            ◀
                          </span>
                        )}
                        {b.continuesAfter && (
                          <span
                            aria-hidden="true"
                            className="absolute right-0.5 text-[10px]"
                          >
                            ▶
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-[#aaa7a1]">
              Green: finished · Blue: still clocked in · Hatched: break
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
