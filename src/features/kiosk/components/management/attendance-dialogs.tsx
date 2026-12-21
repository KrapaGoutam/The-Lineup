"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { validateManualEntryLocalTime } from "@/features/attendance/domain/attendance-manual-entry";
import {
  isOpen,
  type ManagedSession,
} from "../../domain/management-attendance";
import { clock, instantToLocalParts, localToInstantIso } from "./local-time";
import { useAttendanceWrite } from "./use-attendance-write";

const fieldCls = "flex flex-col gap-1";

function Reason({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className={fieldCls}>
      <Label htmlFor="att-reason">Reason (recorded in the audit trail)</Label>
      <Input
        id="att-reason"
        value={value}
        maxLength={500}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Why is this change needed?"
      />
    </div>
  );
}

function Footer({
  pending,
  error,
  onClose,
  submitLabel,
  disabled,
  danger,
}: {
  pending: boolean;
  error: string;
  onClose: () => void;
  submitLabel: string;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-300"
        >
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          className="border-white/20 text-[#f6f3ed] hover:bg-white/10"
          onClick={onClose}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className={
            danger
              ? "bg-red-500 text-white hover:bg-red-500/90"
              : "bg-[#f2a65a] text-[#1c1007] hover:bg-[#f2a65a]/90"
          }
          disabled={pending || disabled}
        >
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </>
  );
}

interface CommonProps {
  timeZone: string;
  today: string;
  nowMs: number;
  onClose: () => void;
  onSaved: () => void;
  onExpired: () => void;
}

export function AddAttendanceDialog({
  employees,
  ...p
}: CommonProps & { employees: ReadonlyArray<{ id: string; name: string }> }) {
  const [profileId, setProfileId] = React.useState("");
  const [date, setDate] = React.useState(p.today);
  const [inTime, setInTime] = React.useState("09:00");
  const [outTime, setOutTime] = React.useState("17:00");
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [local, setLocal] = React.useState("");
  const write = useAttendanceWrite(p);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocal("");
    if (!profileId) return setLocal("Select an employee.");
    const clockInAt = localToInstantIso(date, inTime, p.timeZone);
    let clockOutAt: string | null = null;
    if (!open) {
      // A shift that ends earlier than it starts crosses midnight.
      const outDate =
        outTime <= inTime
          ? new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000)
              .toISOString()
              .slice(0, 10)
          : date;
      clockOutAt = localToInstantIso(outDate, outTime, p.timeZone);
    }
    const check = validateManualEntryLocalTime({
      serviceDate: date,
      clockInAt,
      clockOutAt,
      timeZone: p.timeZone,
      nowMs: p.nowMs,
    });
    if (!check.ok) return setLocal(check.error);
    if (reason.trim().length < 3)
      return setLocal("Enter a reason (at least 3 characters).");
    await write.submit({
      operation: "add",
      items: [{ profileId, serviceDate: date, clockInAt, clockOutAt }],
      reason,
    });
  }

  return (
    <Dialog
      open
      onClose={p.onClose}
      title="Add attendance"
      description="Record a shift that was missed. Times are in the workspace time zone."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <div className={fieldCls}>
          <Label htmlFor="add-emp">Employee</Label>
          <Select
            id="add-emp"
            value={profileId}
            onChange={(e) => setProfileId(e.target.value)}
            required
          >
            <option value="">Select…</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className={fieldCls}>
            <Label htmlFor="add-date">Service date</Label>
            <Input
              id="add-date"
              type="date"
              value={date}
              max={p.today}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div className={fieldCls}>
            <Label htmlFor="add-in">Clock in</Label>
            <Input
              id="add-in"
              type="time"
              value={inTime}
              onChange={(e) => setInTime(e.target.value)}
              required
            />
          </div>
          <div className={fieldCls}>
            <Label htmlFor="add-out">Clock out</Label>
            <Input
              id="add-out"
              type="time"
              value={outTime}
              disabled={open}
              onChange={(e) => setOutTime(e.target.value)}
              required={!open}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={open}
            disabled={date !== p.today}
            onChange={(e) => setOpen(e.target.checked)}
          />
          Still working (leave open) — only for today
        </label>
        <Reason value={reason} onChange={setReason} />
        <Footer
          pending={write.pending}
          error={local || write.error}
          onClose={p.onClose}
          submitLabel="Add attendance"
        />
      </form>
    </Dialog>
  );
}

export function EditAttendanceDialog({
  session,
  ...p
}: CommonProps & { session: ManagedSession }) {
  const inParts = instantToLocalParts(session.clockInAt, p.timeZone);
  const outParts = session.clockOutAt
    ? instantToLocalParts(session.clockOutAt, p.timeZone)
    : null;
  const [inDate, setInDate] = React.useState(inParts.date);
  const [inTime, setInTime] = React.useState(inParts.time);
  const [outDate, setOutDate] = React.useState(outParts?.date ?? "");
  const [outTime, setOutTime] = React.useState(outParts?.time ?? "");
  const [classes, setClasses] = React.useState<Record<number, string>>(() =>
    Object.fromEntries(session.breaks.map((b) => [b.id, b.classification])),
  );
  const [reason, setReason] = React.useState("");
  const [local, setLocal] = React.useState("");
  const write = useAttendanceWrite(p);
  const open = isOpen(session);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocal("");
    const newIn = localToInstantIso(inDate, inTime, p.timeZone);
    const newOut =
      outDate && outTime
        ? localToInstantIso(outDate, outTime, p.timeZone)
        : null;
    if (!open && !newOut)
      return setLocal("A finished shift needs a clock-out time.");
    if (newOut && Date.parse(newOut) <= Date.parse(newIn))
      return setLocal("Clock-out must follow clock-in.");
    if (
      Math.max(Date.parse(newIn), newOut ? Date.parse(newOut) : 0) >
      p.nowMs + 60_000
    )
      return setLocal("Times cannot be in the future.");
    const inChanged = Date.parse(newIn) !== Date.parse(session.clockInAt);
    const outChanged =
      newOut !== null &&
      (!session.clockOutAt ||
        Date.parse(newOut) !== Date.parse(session.clockOutAt));
    const breaks = session.breaks
      .filter((b) => b.end && classes[b.id] !== b.classification)
      .map((b) => ({
        id: b.id,
        pay_classification: classes[b.id] as "paid" | "unpaid" | "unclassified",
      }));
    if (!inChanged && !outChanged && breaks.length === 0)
      return setLocal("Nothing was changed.");
    if (reason.trim().length < 3)
      return setLocal("Enter a reason (at least 3 characters).");
    await write.submit({
      operation: "update",
      items: [
        {
          sessionId: session.id,
          expectedVersion: session.version,
          ...(inChanged ? { clockInAt: newIn } : {}),
          ...(outChanged && newOut ? { clockOutAt: newOut } : {}),
          ...(breaks.length ? { breaks } : {}),
        },
      ],
      reason,
    });
  }

  return (
    <Dialog
      open
      onClose={p.onClose}
      title={`Edit ${session.name}`}
      description={`Service date ${session.serviceDate}. The original record stays in the audit trail.`}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        {session.payrollFrozen && (
          <p
            role="alert"
            className="rounded-xl border border-amber-400/30 bg-amber-950/30 p-3 text-sm text-amber-200"
          >
            A payroll period already exists for this employee and month, so this
            change must be made in the web app.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className={fieldCls}>
            <Label htmlFor="ed-in-d">Clock-in date</Label>
            <Input
              id="ed-in-d"
              type="date"
              value={inDate}
              onChange={(e) => setInDate(e.target.value)}
              required
            />
          </div>
          <div className={fieldCls}>
            <Label htmlFor="ed-in-t">Clock-in time</Label>
            <Input
              id="ed-in-t"
              type="time"
              value={inTime}
              onChange={(e) => setInTime(e.target.value)}
              required
            />
          </div>
          <div className={fieldCls}>
            <Label htmlFor="ed-out-d">Clock-out date</Label>
            <Input
              id="ed-out-d"
              type="date"
              value={outDate}
              onChange={(e) => setOutDate(e.target.value)}
              required={!open}
            />
          </div>
          <div className={fieldCls}>
            <Label htmlFor="ed-out-t">Clock-out time</Label>
            <Input
              id="ed-out-t"
              type="time"
              value={outTime}
              onChange={(e) => setOutTime(e.target.value)}
              required={!open}
            />
          </div>
        </div>
        {open && (
          <p className="text-sm text-[#aaa7a1]">
            This shift is still open. Enter a real end time to close it.
          </p>
        )}
        {session.breaks.some((b) => b.end) && (
          <fieldset className="flex flex-col gap-2 rounded-xl border border-white/10 p-3">
            <legend className="px-1 text-sm font-medium">
              Breaks — are they paid?
            </legend>
            {session.breaks
              .filter((b) => b.end)
              .map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-3"
                >
                  <Label htmlFor={`br-${b.id}`} className="text-sm">
                    {clock(b.start, p.timeZone)} – {clock(b.end, p.timeZone)}
                  </Label>
                  <Select
                    id={`br-${b.id}`}
                    className="max-w-44"
                    value={classes[b.id]}
                    onChange={(e) =>
                      setClasses({ ...classes, [b.id]: e.target.value })
                    }
                  >
                    <option value="unclassified">Not decided</option>
                    <option value="paid">Paid</option>
                    <option value="unpaid">Unpaid</option>
                  </Select>
                </div>
              ))}
          </fieldset>
        )}
        <Reason value={reason} onChange={setReason} />
        <Footer
          pending={write.pending}
          error={local || write.error}
          onClose={p.onClose}
          submitLabel="Save changes"
          disabled={session.payrollFrozen}
        />
      </form>
    </Dialog>
  );
}

export function VoidAttendanceDialog({
  session,
  ...p
}: CommonProps & { session: ManagedSession }) {
  const [reason, setReason] = React.useState("");
  const [local, setLocal] = React.useState("");
  const write = useAttendanceWrite(p);
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 3)
      return setLocal("Enter a reason (at least 3 characters).");
    setLocal("");
    await write.submit({
      operation: "void",
      items: [{ sessionId: session.id, expectedVersion: session.version }],
      reason,
    });
  }
  return (
    <Dialog
      open
      onClose={p.onClose}
      title={`Void ${session.name}'s shift?`}
      description={`${session.serviceDate}, ${clock(session.clockInAt, p.timeZone)} – ${session.clockOutAt ? clock(session.clockOutAt, p.timeZone) : "now"}. The record is kept and marked voided; it no longer counts toward hours.`}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        {session.payrollFrozen && (
          <p
            role="alert"
            className="rounded-xl border border-amber-400/30 bg-amber-950/30 p-3 text-sm text-amber-200"
          >
            A payroll period already exists for this employee and month, so this
            change must be made in the web app.
          </p>
        )}
        <Reason value={reason} onChange={setReason} />
        <Footer
          pending={write.pending}
          error={local || write.error}
          onClose={p.onClose}
          submitLabel="Void shift"
          danger
          disabled={session.payrollFrozen}
        />
      </form>
    </Dialog>
  );
}
