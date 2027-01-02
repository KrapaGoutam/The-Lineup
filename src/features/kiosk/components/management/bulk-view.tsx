"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  MAX_BULK_ENTRIES,
  validateManualEntryLocalTime,
} from "@/features/attendance/domain/attendance-manual-entry";
import {
  clockOutCandidates,
  inRange,
  isOpen,
  resolvePeriod,
  workedSeconds,
  type ManagedSession,
  type PeriodSelection,
} from "../../domain/management-attendance";
import {
  clock,
  duration,
  instantToLocalParts,
  localToInstantIso,
} from "./local-time";
import { PeriodPicker } from "./period-picker";
import type { AttendanceViewProps, SessionActions } from "./types";
import { useAttendanceWrite } from "./use-attendance-write";

type Tab = "clock_out" | "add" | "update" | "void";
const TABS: Array<{ id: Tab; label: string }> = [
  { id: "clock_out", label: "Clock out" },
  { id: "add", label: "Bulk add" },
  { id: "update", label: "Bulk update" },
  { id: "void", label: "Bulk void" },
];
const outline = "border-white/20 text-[#f6f3ed] hover:bg-white/10";
const primary = "bg-[#f2a65a] text-[#1c1007] hover:bg-[#f2a65a]/90";

export function BulkView({
  att,
  actions,
  onExpired,
}: AttendanceViewProps & { actions: SessionActions; onExpired: () => void }) {
  const [tab, setTab] = React.useState<Tab>("clock_out");
  return (
    <section aria-labelledby="bulk-h" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="bulk-h" className="text-xl font-semibold">
          Bulk management
        </h2>
        <div
          role="tablist"
          aria-label="Bulk actions"
          className="flex flex-wrap gap-1 rounded-2xl border border-white/15 p-1"
        >
          {TABS.map((t) => (
            <Button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              type="button"
              variant="ghost"
              className={
                "min-h-11 rounded-xl px-4 " +
                (tab === t.id
                  ? "border border-white/20 bg-white/10 font-semibold text-[#f6f3ed]"
                  : "text-[#aaa7a1] hover:bg-white/5")
              }
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </Button>
          ))}
        </div>
      </div>
      <p className="rounded-xl bg-white/5 px-3 py-2 text-xs text-[#aaa7a1]">
        Every bulk action is all-or-nothing: if any row cannot be saved, nothing
        is changed and the row is named.
      </p>
      <div role="tabpanel">
        {tab === "clock_out" && (
          <ClockOutPanel att={att} actions={actions} onExpired={onExpired} />
        )}
        {tab === "add" && <AddPanel att={att} onExpired={onExpired} />}
        {tab === "update" && (
          <PickPanel mode="update" att={att} onExpired={onExpired} />
        )}
        {tab === "void" && (
          <PickPanel mode="void" att={att} onExpired={onExpired} />
        )}
      </div>
    </section>
  );
}

// ----------------------------------------------------------------- clock out

function ClockOutPanel({
  att,
  actions,
  onExpired,
}: AttendanceViewProps & { actions: SessionActions; onExpired: () => void }) {
  const today = att.clock?.today;
  const { request } = att;
  React.useEffect(() => {
    if (today) request({ from: today, to: today });
  }, [today, request]);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [preview, setPreview] = React.useState<ManagedSession[] | null>(null);
  const data = att.current;
  if (!today || !data) return <p role="status">Loading attendance…</p>;
  const nowMs = Date.parse(data.now);
  const { eligible, overdue } = clockOutCandidates(
    data.sessions,
    nowMs,
    data.today,
  );
  const selected = eligible.filter((s) => picked.has(s.id));

  return (
    <div className="flex flex-col gap-4">
      {eligible.length === 0 ? (
        <p className="text-sm text-[#aaa7a1]">
          Nobody is currently clocked in at this workspace.
        </p>
      ) : (
        <>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#141416]">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 p-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 border-white/20 text-[#f6f3ed] hover:bg-white/10"
                onClick={() =>
                  setPicked(
                    picked.size === eligible.length
                      ? new Set()
                      : new Set(eligible.map((s) => s.id)),
                  )
                }
              >
                {picked.size === eligible.length
                  ? "Clear selection"
                  : "Select all"}
              </Button>
              <span className="pr-2 text-sm text-[#aaa7a1]">
                {selected.length} selected
              </span>
            </div>
            <ul
              aria-label="Clocked in employees"
              className="divide-y divide-white/10"
            >
              {eligible.map((s) => (
                <li key={s.id}>
                  <label className="flex min-h-14 cursor-pointer flex-wrap items-center gap-4 px-4 py-2">
                    <input
                      type="checkbox"
                      className="size-5 accent-[#f2a65a]"
                      checked={picked.has(s.id)}
                      onChange={(e) => {
                        const next = new Set(picked);
                        if (e.target.checked) next.add(s.id);
                        else next.delete(s.id);
                        setPicked(next);
                      }}
                    />
                    <span className="font-semibold">{s.name}</span>
                    <span className="ml-auto font-mono text-sm text-[#aaa7a1]">
                      since {clock(s.clockInAt, data.timeZone)} ·{" "}
                      {duration(workedSeconds(s, nowMs))} worked
                      {s.status === "on_break"
                        ? " · on break (break will be ended)"
                        : ""}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      {overdue.length > 0 && (
        <div
          role="region"
          aria-label="Excluded from All Clock Out"
          className="rounded-2xl border border-red-400/30 bg-red-950/20 p-4"
        >
          <h3 className="font-semibold text-red-200">
            Not included in All Clock Out
          </h3>
          <p className="mt-1 text-sm text-red-100/80">
            These shifts started on an earlier day and have been open over 16
            hours. Closing them now would record the wrong hours, so each needs
            its real end time.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {overdue.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span>
                  <strong>{s.name}</strong> · {s.serviceDate} since{" "}
                  {clock(s.clockInAt, data.timeZone)}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  className="border-red-400/40 text-red-200 hover:bg-red-950/40"
                  onClick={() => actions.onEdit(s)}
                >
                  Set end time
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {eligible.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            className={primary}
            disabled={selected.length === 0}
            onClick={() => setPreview(selected)}
          >
            Clock out selected ({selected.length})
          </Button>
          <Button
            type="button"
            variant="outline"
            className={outline}
            onClick={() => setPreview(eligible)}
          >
            All Clock Out ({eligible.length})
          </Button>
        </div>
      )}
      {preview && (
        <ClockOutConfirm
          sessions={preview}
          timeZone={data.timeZone}
          nowMs={nowMs}
          onClose={() => setPreview(null)}
          onSaved={() => {
            setPreview(null);
            setPicked(new Set());
            att.refresh(true);
          }}
          onExpired={onExpired}
        />
      )}
    </div>
  );
}

function ClockOutConfirm({
  sessions,
  timeZone,
  nowMs,
  onClose,
  onSaved,
  onExpired,
}: {
  sessions: ManagedSession[];
  timeZone: string;
  nowMs: number;
  onClose: () => void;
  onSaved: () => void;
  onExpired: () => void;
}) {
  const write = useAttendanceWrite({ onSaved, onExpired });
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Clock out ${sessions.length} ${sessions.length === 1 ? "employee" : "employees"}?`}
      description="They will be clocked out now. Anyone on a break has the break ended. If any record changed since you opened this list, nothing is saved."
    >
      <ul
        className="flex max-h-[40vh] flex-col gap-1 overflow-y-auto text-sm"
        aria-label="Employees to clock out"
      >
        {sessions.map((s) => (
          <li
            key={s.id}
            className="flex justify-between gap-3 rounded-lg bg-white/5 px-3 py-2"
          >
            <span>{s.name}</span>
            <span className="text-[#aaa7a1]">
              in {clock(s.clockInAt, timeZone)} ·{" "}
              {duration(workedSeconds(s, nowMs))}
            </span>
          </li>
        ))}
      </ul>
      {write.error && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-300"
        >
          {write.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          className={outline}
          onClick={onClose}
          disabled={write.pending}
        >
          Cancel
        </Button>
        <Button
          type="button"
          className={primary}
          disabled={write.pending}
          onClick={() =>
            void write.submit({
              operation: "clock_out",
              items: sessions.map((s) => ({
                sessionId: s.id,
                expectedVersion: s.version,
              })),
              reason: null,
            })
          }
        >
          {write.pending ? "Clocking out…" : `Clock out ${sessions.length}`}
        </Button>
      </div>
    </Dialog>
  );
}

// ----------------------------------------------------------------- bulk add

interface AddRow {
  id: number;
  profileId: string;
  date: string;
  inTime: string;
  outTime: string;
}

function AddPanel({
  att,
  onExpired,
}: AttendanceViewProps & { onExpired: () => void }) {
  const today = att.clock?.today;
  const { request } = att;
  React.useEffect(() => {
    if (today) request({ from: today, to: today });
  }, [today, request]);
  const nextId = React.useRef(2);
  const [rows, setRows] = React.useState<AddRow[]>([]);
  const [reason, setReason] = React.useState("");
  const [local, setLocal] = React.useState("");
  const [done, setDone] = React.useState("");
  const write = useAttendanceWrite({
    onSaved: () => {
      setDone(
        `Added ${rows.length} ${rows.length === 1 ? "shift" : "shifts"}.`,
      );
      setRows([]);
      setReason("");
      att.refresh(true);
    },
    onExpired,
  });
  const data = att.current;
  if (!today || !data) return <p role="status">Loading attendance…</p>;
  const view = rows.length
    ? rows
    : [
        {
          id: 1,
          profileId: "",
          date: today,
          inTime: "09:00",
          outTime: "17:00",
        },
      ];
  const set = (id: number, patch: Partial<AddRow>) =>
    setRows(view.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLocal("");
    setDone("");
    const items = [];
    for (const [i, r] of view.entries()) {
      if (!r.profileId) return setLocal(`Row ${i + 1}: select an employee.`);
      const clockInAt = localToInstantIso(r.date, r.inTime, data!.timeZone);
      const outDate =
        r.outTime <= r.inTime
          ? new Date(Date.parse(`${r.date}T00:00:00Z`) + 86_400_000)
              .toISOString()
              .slice(0, 10)
          : r.date;
      const clockOutAt = localToInstantIso(outDate, r.outTime, data!.timeZone);
      const check = validateManualEntryLocalTime({
        serviceDate: r.date,
        clockInAt,
        clockOutAt,
        timeZone: data!.timeZone,
        nowMs: Date.parse(data!.now),
      });
      if (!check.ok) return setLocal(`Row ${i + 1}: ${check.error}`);
      items.push({
        profileId: r.profileId,
        serviceDate: r.date,
        clockInAt,
        clockOutAt,
      });
    }
    if (reason.trim().length < 3)
      return setLocal("Enter a reason (at least 3 characters).");
    setRows(view);
    await write.submit({ operation: "add", items, reason });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2" aria-label="Shifts to add">
        {view.map((r, i) => (
          <li
            key={r.id}
            className="grid grid-cols-2 items-end gap-2 rounded-xl border border-white/10 bg-[#0f0f11] p-3 sm:grid-cols-[2fr_1.2fr_1fr_1fr_auto]"
          >
            <div className="col-span-2 flex flex-col gap-1 sm:col-span-1">
              <Label className="text-[#f6f3ed]" htmlFor={`ba-e-${r.id}`}>
                Row {i + 1} employee
              </Label>
              <Select
                id={`ba-e-${r.id}`}
                value={r.profileId}
                onChange={(e) => set(r.id, { profileId: e.target.value })}
              >
                <option value="">Select…</option>
                {data.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[#f6f3ed]" htmlFor={`ba-d-${r.id}`}>
                Date
              </Label>
              <Input
                id={`ba-d-${r.id}`}
                type="date"
                value={r.date}
                max={today}
                onChange={(e) => set(r.id, { date: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[#f6f3ed]" htmlFor={`ba-i-${r.id}`}>
                In
              </Label>
              <Input
                id={`ba-i-${r.id}`}
                type="time"
                value={r.inTime}
                onChange={(e) => set(r.id, { inTime: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[#f6f3ed]" htmlFor={`ba-o-${r.id}`}>
                Out
              </Label>
              <Input
                id={`ba-o-${r.id}`}
                type="time"
                value={r.outTime}
                onChange={(e) => set(r.id, { outTime: e.target.value })}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              className={outline}
              disabled={view.length === 1}
              onClick={() => setRows(view.filter((x) => x.id !== r.id))}
              aria-label={`Remove row ${i + 1}`}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          className={outline}
          disabled={view.length >= MAX_BULK_ENTRIES}
          onClick={() =>
            setRows([
              ...view,
              { ...view[view.length - 1], id: nextId.current++ },
            ])
          }
        >
          Add row ({view.length}/{MAX_BULK_ENTRIES})
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <Label className="text-[#f6f3ed]" htmlFor="ba-reason">
          Reason for all rows (recorded in the audit trail)
        </Label>
        <Input
          id="ba-reason"
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      {(local || write.error) && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-300"
        >
          {local || write.error}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-emerald-300">
          {done}
        </p>
      )}
      <div>
        <Button type="submit" className={primary} disabled={write.pending}>
          {write.pending
            ? "Saving…"
            : `Add ${view.length} ${view.length === 1 ? "shift" : "shifts"}`}
        </Button>
      </div>
    </form>
  );
}

// ----------------------------------------------------------------- bulk update / void

function PickPanel({
  mode,
  att,
  onExpired,
}: AttendanceViewProps & { mode: "update" | "void"; onExpired: () => void }) {
  const today = att.clock?.today;
  const [selection, setSelection] = React.useState<PeriodSelection>({
    type: "this_week",
  });
  const period = today ? resolvePeriod(selection, today) : null;
  const { request } = att;
  React.useEffect(() => {
    if (period) request({ from: period.start, to: period.end });
  }, [period?.start, period?.end, request]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [edits, setEdits] = React.useState<
    Record<string, { inTime: string; outTime: string }>
  >({});
  const [reason, setReason] = React.useState("");
  const [local, setLocal] = React.useState("");
  const [confirm, setConfirm] = React.useState(false);
  const [done, setDone] = React.useState("");
  const write = useAttendanceWrite({
    onSaved: () => {
      setDone(
        `${mode === "void" ? "Voided" : "Updated"} ${picked.size} ${picked.size === 1 ? "shift" : "shifts"}.`,
      );
      setPicked(new Set());
      setEdits({});
      setReason("");
      setConfirm(false);
      att.refresh(true);
    },
    onExpired,
  });
  const data = att.current;
  if (!today || !period) return <p role="status">Loading attendance…</p>;
  const rows = data
    ? data.sessions
        .filter(
          (s) =>
            s.status !== "voided" &&
            inRange(s.serviceDate, period.start, period.end),
        )
        .sort(
          (a, b) =>
            a.serviceDate.localeCompare(b.serviceDate) ||
            Date.parse(a.clockInAt) - Date.parse(b.clockInAt),
        )
    : [];

  function buildItems() {
    const items: Array<Record<string, unknown>> = [];
    for (const s of rows.filter((r) => picked.has(r.id))) {
      if (mode === "void") {
        items.push({ sessionId: s.id, expectedVersion: s.version });
        continue;
      }
      const e = edits[s.id];
      const tz = data!.timeZone;
      const inParts = instantToLocalParts(s.clockInAt, tz);
      const outParts = s.clockOutAt
        ? instantToLocalParts(s.clockOutAt, tz)
        : null;
      const inTime = e?.inTime ?? inParts.time;
      const outTime = e?.outTime ?? outParts?.time ?? "";
      const newIn = localToInstantIso(inParts.date, inTime, tz);
      const newOut =
        outParts && outTime
          ? localToInstantIso(outParts.date, outTime, tz)
          : null;
      const inChanged = Date.parse(newIn) !== Date.parse(s.clockInAt);
      const outChanged =
        newOut !== null &&
        (!s.clockOutAt || Date.parse(newOut) !== Date.parse(s.clockOutAt));
      if (!inChanged && !outChanged) {
        setLocal(
          `${s.name} ${s.serviceDate}: change a time or clear the selection.`,
        );
        return null;
      }
      items.push({
        sessionId: s.id,
        expectedVersion: s.version,
        ...(inChanged ? { clockInAt: newIn } : {}),
        ...(outChanged ? { clockOutAt: newOut } : {}),
      });
    }
    return items;
  }

  function review(e: React.FormEvent) {
    e.preventDefault();
    setLocal("");
    setDone("");
    if (picked.size === 0) return setLocal("Select at least one shift.");
    if (reason.trim().length < 3)
      return setLocal("Enter a reason (at least 3 characters).");
    const items = buildItems();
    if (!items) return;
    if (mode === "void") return setConfirm(true);
    void write.submit({ operation: "update", items: items as never, reason });
  }

  return (
    <form onSubmit={review} className="flex flex-col gap-3">
      <PeriodPicker
        idPrefix={`bulk-${mode}`}
        value={selection}
        today={today}
        onChange={(s) => {
          setPicked(new Set());
          setSelection(s);
        }}
      />
      {!data ? (
        <p role="status">Loading attendance…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-[#aaa7a1]">No shifts in this period.</p>
      ) : (
        <ul aria-label="Shifts" className="flex flex-col gap-2">
          {rows.map((s) => {
            const parts = instantToLocalParts(s.clockInAt, data.timeZone);
            const outParts = s.clockOutAt
              ? instantToLocalParts(s.clockOutAt, data.timeZone)
              : null;
            const e = edits[s.id];
            return (
              <li
                key={s.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#0f0f11] p-3"
              >
                <input
                  type="checkbox"
                  aria-label={`Select ${s.name} ${s.serviceDate}`}
                  disabled={
                    s.payrollFrozen || (mode === "update" && isOpen(s) && false)
                  }
                  checked={picked.has(s.id)}
                  onChange={(ev) => {
                    const n = new Set(picked);
                    if (ev.target.checked) n.add(s.id);
                    else n.delete(s.id);
                    setPicked(n);
                  }}
                />
                <div className="min-w-40 flex-1">
                  <p className="font-medium">{s.name}</p>
                  <p className="text-sm text-[#aaa7a1]">
                    {s.serviceDate} · {clock(s.clockInAt, data.timeZone)} –{" "}
                    {s.clockOutAt ? clock(s.clockOutAt, data.timeZone) : "open"}
                  </p>
                </div>
                {s.payrollFrozen && (
                  <span className="text-xs text-[#aaa7a1]">
                    Payroll period exists — use the web app
                  </span>
                )}
                {mode === "update" && picked.has(s.id) && !s.payrollFrozen && (
                  <div className="flex items-end gap-2">
                    <div className="flex flex-col gap-1">
                      <Label
                        className="text-[#f6f3ed]"
                        htmlFor={`bu-i-${s.id}`}
                      >
                        In
                      </Label>
                      <Input
                        id={`bu-i-${s.id}`}
                        type="time"
                        value={e?.inTime ?? parts.time}
                        onChange={(ev) =>
                          setEdits({
                            ...edits,
                            [s.id]: {
                              inTime: ev.target.value,
                              outTime: e?.outTime ?? outParts?.time ?? "",
                            },
                          })
                        }
                      />
                    </div>
                    {outParts && (
                      <div className="flex flex-col gap-1">
                        <Label
                          className="text-[#f6f3ed]"
                          htmlFor={`bu-o-${s.id}`}
                        >
                          Out
                        </Label>
                        <Input
                          id={`bu-o-${s.id}`}
                          type="time"
                          value={e?.outTime ?? outParts.time}
                          onChange={(ev) =>
                            setEdits({
                              ...edits,
                              [s.id]: {
                                inTime: e?.inTime ?? parts.time,
                                outTime: ev.target.value,
                              },
                            })
                          }
                        />
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-col gap-1">
        <Label className="text-[#f6f3ed]" htmlFor={`bulk-${mode}-reason`}>
          Reason for all selected shifts (recorded in the audit trail)
        </Label>
        <Input
          id={`bulk-${mode}-reason`}
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      {(local || write.error) && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-300"
        >
          {local || write.error}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-emerald-300">
          {done}
        </p>
      )}
      <div>
        <Button
          type="submit"
          className={
            mode === "void"
              ? "bg-red-500 text-white hover:bg-red-500/90"
              : primary
          }
          disabled={write.pending || picked.size === 0}
        >
          {mode === "void"
            ? `Void ${picked.size} selected…`
            : write.pending
              ? "Saving…"
              : `Update ${picked.size} selected`}
        </Button>
      </div>
      {confirm && (
        <Dialog
          open
          onClose={() => setConfirm(false)}
          title={`Void ${picked.size} ${picked.size === 1 ? "shift" : "shifts"}?`}
          description="Records are kept and marked voided; they stop counting toward hours. If any record changed since you opened this list, nothing is saved."
        >
          {write.error && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-300"
            >
              {write.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className={outline}
              onClick={() => setConfirm(false)}
              disabled={write.pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-red-500 text-white hover:bg-red-500/90"
              disabled={write.pending}
              onClick={() =>
                void write.submit({
                  operation: "void",
                  items: buildItems() as never,
                  reason,
                })
              }
            >
              {write.pending ? "Voiding…" : "Void shifts"}
            </Button>
          </div>
        </Dialog>
      )}
    </form>
  );
}
