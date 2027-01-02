"use client";

import { ReportPageSetupFor } from "@/features/print-management/components/print-layout-provider";
import * as React from "react";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  autoClockOutLabel,
  employeeSummaries,
  inRange,
  isOverdue,
  resolvePeriod,
  workedSeconds,
  type ManagedSession,
  type PeriodSelection,
} from "../../domain/management-attendance";
import {
  buildShiftsCsv,
  buildTotalsCsv,
} from "../../domain/management-attendance-export";
import { clock, hours } from "./local-time";
import { PeriodPicker } from "./period-picker";
import { SessionRecord } from "./session-record";
import type { AttendanceViewProps, SessionActions } from "./types";

function download(filename: string, csv: string) {
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AttendanceView({
  att,
  actions,
  onAdd,
  initialFilter,
}: AttendanceViewProps & {
  actions: SessionActions;
  onAdd: () => void;
  initialFilter: "all" | "needs_clock_out";
}) {
  const today = att.clock?.today;
  const [selection, setSelection] = React.useState<PeriodSelection>({
    type: "this_week",
  });
  const [employee, setEmployee] = React.useState("");
  const [onlyOverdue, setOnlyOverdue] = React.useState(
    initialFilter === "needs_clock_out",
  );
  const period = today ? resolvePeriod(selection, today) : null;
  const { request } = att;
  React.useEffect(() => {
    if (period) request({ from: period.start, to: period.end });
  }, [period?.start, period?.end, request]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!today || !period) return <p role="status">Loading attendance…</p>;
  const data = att.current;
  const nowMs = data ? Date.parse(data.now) : 0;
  const rows: ManagedSession[] = data
    ? data.sessions
        .filter(
          (s) =>
            s.status !== "voided" &&
            (onlyOverdue
              ? isOverdue(s, nowMs, data.today)
              : inRange(s.serviceDate, period.start, period.end)) &&
            (!employee || s.profileId === employee),
        )
        .sort(
          (a, b) =>
            b.serviceDate.localeCompare(a.serviceDate) ||
            Date.parse(b.clockInAt) - Date.parse(a.clockInAt),
        )
    : [];
  const people = data
    ? employeeSummaries(
        rows.filter((r) => inRange(r.serviceDate, period.start, period.end)),
        period,
        nowMs,
      )
    : [];
  const names = data
    ? [...new Map(data.sessions.map((s) => [s.profileId, s.name]))].sort(
        (a, b) => a[1].localeCompare(b[1]),
      )
    : [];
  const scoped = rows.filter((r) =>
    inRange(r.serviceDate, period.start, period.end),
  );

  return (
    <section aria-labelledby="att-h" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="att-h" className="text-xl font-semibold">
          Attendance
        </h2>
        <PeriodPicker
          idPrefix="att"
          value={selection}
          today={today}
          onChange={(s) => {
            setOnlyOverdue(false);
            setSelection(s);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          className="min-h-12 bg-[#f2a65a] px-5 text-[#1c1007] hover:bg-[#f2a65a]/90"
          onClick={onAdd}
          disabled={!data}
        >
          + Add attendance
        </Button>
        <div className="flex min-w-48 items-center gap-2">
          <Label className="sr-only text-[#f6f3ed]" htmlFor="att-emp">
            Employee
          </Label>
          <Select
            id="att-emp"
            value={employee}
            onChange={(e) => setEmployee(e.target.value)}
          >
            <option value="">All employees</option>
            {names.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        <label className="flex min-h-12 items-center gap-2 rounded-xl border border-white/15 px-3 text-sm">
          <input
            type="checkbox"
            checked={onlyOverdue}
            onChange={(e) => setOnlyOverdue(e.target.checked)}
          />
          Only shifts needing a clock-out (any date)
        </label>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="border-white/20 text-[#f6f3ed] hover:bg-white/10"
            disabled={!data}
            onClick={() => window.print()}
          >
            <Printer aria-hidden="true" /> Print
          </Button>
          <Button
            type="button"
            variant="outline"
            className="border-white/20 text-[#f6f3ed] hover:bg-white/10"
            disabled={!data}
            onClick={() =>
              data &&
              download(
                `attendance-shifts-${period.start}-${period.end}.csv`,
                buildShiftsCsv(data.sessions, period, data.timeZone, nowMs),
              )
            }
          >
            <Download aria-hidden="true" /> Shifts CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            className="border-white/20 text-[#f6f3ed] hover:bg-white/10"
            disabled={!data}
            onClick={() =>
              data &&
              download(
                `attendance-totals-${period.start}-${period.end}.csv`,
                buildTotalsCsv(data.sessions, period, nowMs),
              )
            }
          >
            <Download aria-hidden="true" /> Totals CSV
          </Button>
        </div>
      </div>
      {!data ? (
        <p role="status">Loading attendance…</p>
      ) : (
        <>
          {data.truncated && (
            <p role="alert" className="text-sm text-amber-300">
              This period has more records than can be shown. Choose a shorter
              period.
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr] lg:items-start">
            <div
              tabIndex={0}
              role="region"
              aria-label="Attendance shifts"
              className="overflow-x-auto rounded-2xl border border-white/10 bg-[#141416] lg:col-start-1 lg:row-start-1 lg:self-start"
            >
              <h3 className="border-b border-white/10 px-4 py-3 text-base font-semibold">
                Totals
              </h3>
              <table className="w-full min-w-[28rem] text-left text-sm">
                <caption className="sr-only">
                  Hours by employee for {period.label}
                </caption>
                <thead className="text-xs text-[#aaa7a1]">
                  <tr>
                    <th scope="col" className="p-3">
                      Employee
                    </th>
                    <th scope="col" className="p-3">
                      Days
                    </th>
                    <th scope="col" className="p-3">
                      Shifts
                    </th>
                    <th scope="col" className="p-3">
                      Worked
                    </th>
                    <th scope="col" className="p-3">
                      Payable
                    </th>
                    <th scope="col" className="p-3">
                      Needs attention
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {people.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-3 text-[#aaa7a1]">
                        No attendance in this period.
                      </td>
                    </tr>
                  ) : (
                    people.map((p) => (
                      <tr
                        key={p.profileId}
                        className="border-t border-white/10"
                      >
                        <th scope="row" className="p-3 font-medium">
                          {p.name}
                        </th>
                        <td className="p-3 tabular-nums">{p.daysWorked}</td>
                        <td className="p-3 tabular-nums">{p.shifts}</td>
                        <td className="p-3 tabular-nums">
                          {hours(p.workedSeconds)}
                        </td>
                        <td className="p-3 tabular-nums">
                          {hours(p.payableSeconds)}
                        </td>
                        <td className="p-3 text-xs text-[#aaa7a1]">
                          {[
                            p.openShifts ? `${p.openShifts} open` : "",
                            p.shiftsNeedingBreakReview
                              ? `${p.shiftsNeedingBreakReview} unclassified break`
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="lg:col-start-2 lg:row-start-1">
              <h3 className="mb-2 px-1 text-base font-semibold">Shifts</h3>
              <ul aria-label="Shifts" className="flex flex-col gap-2">
                {rows.map((s) => (
                  <SessionRecord
                    key={s.id}
                    session={s}
                    timeZone={data.timeZone}
                    nowMs={nowMs}
                    today={data.today}
                    actions={actions}
                    showDate
                  />
                ))}
              </ul>
            </div>
          </div>
          {/* Print view: the same rows and totals as the screen. */}
          <div
            className="kiosk-print-root hidden print:block"
            aria-hidden="true"
          >
            <ReportPageSetupFor templateId="kiosk-timesheet" />
            <style>{`@media print { body * { visibility: hidden !important; } .kiosk-print-root, .kiosk-print-root * { visibility: visible !important; } .kiosk-print-root { position: absolute; left: 0; top: 0; width: 100%; background: white; padding: 16px; } }`}</style>
            <PrintReport
              title={period.label}
              range={`${period.start} to ${period.end}`}
              people={people}
              rows={scoped}
              timeZone={data.timeZone}
              nowMs={nowMs}
            />
          </div>
        </>
      )}
    </section>
  );
}

function PrintReport({
  title,
  range,
  people,
  rows,
  timeZone,
  nowMs,
}: {
  title: string;
  range: string;
  people: ReturnType<typeof employeeSummaries>;
  rows: ManagedSession[];
  timeZone: string;
  nowMs: number;
}) {
  return (
    <div className="text-black">
      <h1 className="text-xl font-bold">Attendance report — {title}</h1>
      <p className="text-sm">
        {range} · {timeZone}
      </p>
      <h2 className="mt-4 font-semibold">Employee totals</h2>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-black text-left">
            <th>Employee</th>
            <th>Days</th>
            <th>Shifts</th>
            <th>Worked</th>
            <th>Payable</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.profileId} className="border-b border-gray-300">
              <td>{p.name}</td>
              <td>{p.daysWorked}</td>
              <td>{p.shifts}</td>
              <td>{hours(p.workedSeconds)}</td>
              <td>{hours(p.payableSeconds)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2 className="mt-4 font-semibold">Shifts</h2>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-black text-left">
            <th>Date</th>
            <th>Employee</th>
            <th>In</th>
            <th>Out</th>
            <th>Worked</th>
            <th>Payable</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {[...rows]
            .sort(
              (a, b) =>
                a.serviceDate.localeCompare(b.serviceDate) ||
                a.name.localeCompare(b.name),
            )
            .map((s) => (
              <tr key={s.id} className="border-b border-gray-300">
                <td>{s.serviceDate}</td>
                <td>{s.name}</td>
                <td>{clock(s.clockInAt, timeZone)}</td>
                <td>{s.clockOutAt ? clock(s.clockOutAt, timeZone) : "open"}</td>
                <td>{hours(workedSeconds(s, nowMs))}</td>
                <td>
                  {s.status === "active" || s.status === "on_break"
                    ? "—"
                    : hours(s.netPayableSeconds)}
                </td>
                <td>{autoClockOutLabel(s) ?? ""}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
