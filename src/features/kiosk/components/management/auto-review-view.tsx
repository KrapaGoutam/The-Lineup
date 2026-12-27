"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  kioskAutoReviewReadAction,
  kioskAutoReviewResolveAction,
} from "../../actions/kiosk-management-auto-actions";
import type {
  AutoReviewItem,
  AutoReviewResult,
} from "../../data/kiosk-management-auto";
import { formatWallTime, reasonText } from "../../domain/auto-clock-out";
import { Chip } from "./badges";
import { clock, instantToLocalParts, localToInstantIso } from "./local-time";

const outlineBtn = "border-white/20 text-[#f6f3ed] hover:bg-white/10";
const primaryBtn = "bg-[#f2a65a] text-[#1c1007] hover:bg-[#f2a65a]/90";
const POLL_MS = 30_000;

type Filter = "open" | "resolved";
type Dialogue = { kind: "correct" | "acknowledge"; item: AutoReviewItem };

const STATE_LABEL: Record<AutoReviewItem["reviewState"], string> = {
  open: "Needs review",
  confirmed: "Confirmed",
  corrected: "Corrected",
  acknowledged: "Acknowledged",
};

/**
 * The Automatic Clock-Out Review Inbox. Owners and enabled managers. Every action goes
 * through the guarded server action; the database re-checks authority, the payroll freeze
 * and the record version, so a stale tab cannot overwrite a newer change.
 */
export function AutoReviewView({
  onExpired,
  onOpenAttendance,
  onCountChange,
}: {
  onExpired: () => void;
  onOpenAttendance: () => void;
  onCountChange?: (openCount: number) => void;
}) {
  const [filter, setFilter] = React.useState<Filter>("open");
  const [data, setData] = React.useState<AutoReviewResult | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [dialogue, setDialogue] = React.useState<Dialogue | null>(null);
  const [busyId, setBusyId] = React.useState<number | null>(null);
  const seq = React.useRef(0);
  const keys = React.useRef(new Map<string, string>());
  const expired = React.useRef(onExpired);
  const counted = React.useRef(onCountChange);
  React.useEffect(() => {
    expired.current = onExpired;
    counted.current = onCountChange;
  }, [onExpired, onCountChange]);

  const load = React.useCallback(
    async (state: Filter, interactive: boolean) => {
      const id = ++seq.current;
      if (interactive) setLoading(true);
      const result = await kioskAutoReviewReadAction({ state, interactive });
      if (id !== seq.current) return;
      setLoading(false);
      if (!result.ok) {
        if (result.code === "session_expired") expired.current();
        else setError(result.error);
        return;
      }
      setError("");
      setData(result.data);
      if (result.data.available) counted.current?.(result.data.openCount);
    },
    [],
  );

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial async load of an external system
    void load(filter, true);
  }, [filter, load]);

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(filter, false);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [filter, load]);

  /** One key per item and action until it succeeds, so a retry replays instead of duplicating. */
  function keyFor(item: AutoReviewItem, action: string, extra = ""): string {
    const slot = `${item.id}:${action}:${item.sessionVersion}:${extra}`;
    const existing = keys.current.get(slot);
    if (existing) return existing;
    const created = `autoreview-${crypto.randomUUID()}`;
    keys.current.set(slot, created);
    return created;
  }

  async function resolve(
    item: AutoReviewItem,
    body:
      | { action: "confirm" }
      | { action: "correct"; clockOutAt: string; reason: string }
      | { action: "acknowledge"; reason: string },
  ): Promise<string | null> {
    if (busyId !== null) return "Another change is in progress.";
    setBusyId(item.id);
    setNotice("");
    try {
      const extra =
        body.action === "correct"
          ? `${body.clockOutAt}|${body.reason}`
          : body.action === "acknowledge"
            ? body.reason
            : "";
      const key = keyFor(item, body.action, extra);
      const result = await kioskAutoReviewResolveAction({
        ...body,
        itemId: item.id,
        expectedVersion: item.sessionVersion,
        key,
      });
      if (!result.ok) {
        if (result.code === "session_expired") {
          expired.current();
          return null;
        }
        if (result.code === "stale") void load(filter, true);
        return result.error;
      }
      keys.current.delete(`${item.id}:${body.action}:${item.sessionVersion}:`);
      setNotice(
        body.action === "confirm"
          ? `${item.name}'s clock-out was confirmed and is now counted for payroll.`
          : body.action === "correct"
            ? `${item.name}'s clock-out time was corrected.`
            : "Marked as reviewed.",
      );
      setDialogue(null);
      await load(filter, true);
      return null;
    } finally {
      setBusyId(null);
    }
  }

  const available = data && data.available ? data : null;
  const timeZone = available?.timeZone ?? "UTC";

  return (
    <section aria-labelledby="ar-h" className="flex flex-col gap-4">
      <div>
        <h2 id="ar-h" className="text-xl font-semibold">
          Automatic Clock-Out Review
        </h2>
        <p className="mt-1 text-sm text-[#aaa7a1]">
          Shifts the system closed, and shifts it could not safely close. Closed
          shifts are not counted for payroll until someone confirms or corrects
          them.
        </p>
      </div>

      <div role="group" aria-label="Show" className="flex gap-2">
        {(["open", "resolved"] as const).map((f) => (
          <Button
            key={f}
            type="button"
            aria-pressed={filter === f}
            variant={filter === f ? "default" : "outline"}
            className={filter === f ? primaryBtn : outlineBtn}
            onClick={() => setFilter(f)}
          >
            {f === "open"
              ? `Needs review${available ? ` (${available.openCount})` : ""}`
              : "Resolved"}
          </Button>
        ))}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-300"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-emerald-300">
          {notice}
        </p>
      )}

      {loading && !data ? (
        <p role="status">Loading…</p>
      ) : data && !data.available ? (
        <p role="status" className="rounded-2xl border border-white/10 p-4">
          TheLineup attendance is not turned on for this workspace, so there is
          nothing to review.
        </p>
      ) : available && available.items.length === 0 ? (
        <p role="status" className="rounded-2xl border border-white/10 p-4">
          {filter === "open"
            ? "Nothing needs review. 🎉"
            : "No resolved items yet."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {available?.items.map((item) => (
            <ReviewCard
              key={item.id}
              item={item}
              timeZone={timeZone}
              busy={busyId === item.id}
              disabled={busyId !== null}
              onConfirm={() =>
                void resolve(item, { action: "confirm" }).then(
                  (e) => e && setError(e),
                )
              }
              onCorrect={() => setDialogue({ kind: "correct", item })}
              onAcknowledge={() => setDialogue({ kind: "acknowledge", item })}
              onOpenAttendance={onOpenAttendance}
            />
          ))}
        </ul>
      )}

      {dialogue && (
        <ResolveDialog
          dialogue={dialogue}
          timeZone={timeZone}
          pending={busyId === dialogue.item.id}
          onClose={() => setDialogue(null)}
          onSubmit={(body) => resolve(dialogue.item, body)}
        />
      )}
    </section>
  );
}

function ReviewCard({
  item,
  timeZone,
  busy,
  disabled,
  onConfirm,
  onCorrect,
  onAcknowledge,
  onOpenAttendance,
}: {
  item: AutoReviewItem;
  timeZone: string;
  busy: boolean;
  disabled: boolean;
  onConfirm: () => void;
  onCorrect: () => void;
  onAcknowledge: () => void;
  onOpenAttendance: () => void;
}) {
  const isClosed = item.outcome === "closed";
  const open = item.reviewState === "open";
  const frozen = item.payrollFrozen;
  const label = `${item.name} ${item.serviceDate}`;
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#0f0f11] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">{item.name}</p>
          <p className="text-sm text-[#aaa7a1]">
            {item.serviceDate} · in {clock(item.clockInAt, timeZone)} ·{" "}
            {isClosed
              ? `closed automatically at ${clock(item.recordedClockOutAt, timeZone)}`
              : item.clockOutAt
                ? `now out at ${clock(item.clockOutAt, timeZone)}`
                : "still open"}
          </p>
        </div>
        <Chip
          cls={
            open
              ? "border-amber-400/40 text-amber-300"
              : "border-emerald-400/40 text-emerald-300"
          }
        >
          {STATE_LABEL[item.reviewState]}
        </Chip>
      </div>

      {isClosed ? (
        <p className="text-sm text-[#aaa7a1]">
          Recorded at the schedule time ({formatWallTime(item.fallback)}) after
          the {formatWallTime(item.deadline)} check
          {item.processedAt
            ? `; processed ${clock(item.processedAt, timeZone)}`
            : ""}
          . Not counted for payroll until confirmed or corrected.
        </p>
      ) : (
        <p className="text-sm text-amber-200">{reasonText(item.reason)}</p>
      )}

      {!open && (
        <p className="text-sm text-[#aaa7a1]">
          {item.resolvedBy ? `${item.resolvedBy}` : "A manager"}{" "}
          {item.reviewState} this
          {item.resolvedAt ? ` at ${clock(item.resolvedAt, timeZone)}` : ""}
          {item.correctedClockOutAt
            ? ` (new clock-out ${clock(item.correctedClockOutAt, timeZone)})`
            : ""}
          {item.resolutionNote ? `. “${item.resolutionNote}”` : "."}
        </p>
      )}

      {open && frozen && (
        <p className="text-sm text-[#aaa7a1]">
          A payroll period already exists for this employee and month. This
          cannot be changed here — use the web app.
        </p>
      )}

      {open && (
        <div className="flex flex-wrap gap-2">
          {isClosed ? (
            <>
              <Button
                type="button"
                className={primaryBtn}
                disabled={disabled || frozen}
                aria-label={`Confirm clock-out for ${label}`}
                onClick={onConfirm}
              >
                {busy ? "Saving…" : "Confirm"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={outlineBtn}
                disabled={disabled || frozen}
                aria-label={`Correct clock-out time for ${label}`}
                onClick={onCorrect}
              >
                Correct time…
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                className={outlineBtn}
                onClick={onOpenAttendance}
              >
                Open Attendance
              </Button>
              <Button
                type="button"
                variant="outline"
                className={outlineBtn}
                disabled={disabled}
                aria-label={`Mark ${label} as reviewed`}
                onClick={onAcknowledge}
              >
                Mark reviewed…
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function ResolveDialog({
  dialogue,
  timeZone,
  pending,
  onClose,
  onSubmit,
}: {
  dialogue: Dialogue;
  timeZone: string;
  pending: boolean;
  onClose: () => void;
  onSubmit: (
    body:
      | { action: "correct"; clockOutAt: string; reason: string }
      | { action: "acknowledge"; reason: string },
  ) => Promise<string | null>;
}) {
  const { item, kind } = dialogue;
  const start = React.useMemo(
    () =>
      instantToLocalParts(
        item.recordedClockOutAt ?? item.clockOutAt ?? item.clockInAt,
        timeZone,
      ),
    [item, timeZone],
  );
  const [date, setDate] = React.useState(start.date);
  const [time, setTime] = React.useState(start.time);
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (reason.trim().length < 3)
      return setError("Enter a note (at least 3 characters).");
    if (kind === "correct") {
      const out = localToInstantIso(date, time, timeZone);
      if (Date.parse(out) <= Date.parse(item.clockInAt))
        return setError("The clock-out must be after the clock-in.");
      if (Date.parse(out) > Date.now())
        return setError("The clock-out cannot be in the future.");
      const failure = await onSubmit({
        action: "correct",
        clockOutAt: out,
        reason: reason.trim(),
      });
      if (failure) setError(failure);
      return;
    }
    const failure = await onSubmit({
      action: "acknowledge",
      reason: reason.trim(),
    });
    if (failure) setError(failure);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={kind === "correct" ? "Correct clock-out time" : "Mark as reviewed"}
      description={
        kind === "correct"
          ? `${item.name} · ${item.serviceDate}. The original automatic clock-out stays in the history. Times are in the workspace time zone.`
          : `${item.name} · ${item.serviceDate}. Use this after you have dealt with the shift in Attendance.`
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        {kind === "correct" && (
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="ar-date">Clock-out date</Label>
              <Input
                id="ar-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="ar-time">Clock-out time</Label>
              <Input
                id="ar-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                required
              />
            </div>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor="ar-reason">
            {kind === "correct"
              ? "Reason (recorded in the audit trail)"
              : "Note"}
          </Label>
          <Input
            id="ar-reason"
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            required
          />
        </div>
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
            className={outlineBtn}
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button type="submit" className={primaryBtn} disabled={pending}>
            {pending
              ? "Saving…"
              : kind === "correct"
                ? "Save correction"
                : "Mark reviewed"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
