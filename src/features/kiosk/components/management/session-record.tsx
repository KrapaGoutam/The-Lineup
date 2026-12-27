"use client";

import { Button } from "@/components/ui/button";
import { crossesLocalMidnight } from "@/features/attendance/domain/native-report";
import {
  isAutoClosed,
  isOpen,
  needsBreakReview,
  sessionState,
  workedSeconds,
  type ManagedSession,
} from "../../domain/management-attendance";
import { Chip, StateChip } from "./badges";
import { clock, duration, hours } from "./local-time";
import type { SessionActions } from "./types";

export function SessionRecord({
  session,
  timeZone,
  nowMs,
  today,
  actions,
  showDate = false,
}: {
  session: ManagedSession;
  timeZone: string;
  nowMs: number;
  today: string;
  actions?: SessionActions;
  showDate?: boolean;
}) {
  const state = sessionState(session, nowMs, today);
  const overnight = crossesLocalMidnight(
    session.clockInAt,
    session.clockOutAt,
    timeZone,
  );
  const frozen = session.payrollFrozen;
  const voided = session.status === "voided";
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0f0f11] p-3">
      <div className="min-w-48 flex-1">
        <p className="font-medium">{session.name}</p>
        <p className="text-sm text-[#aaa7a1]">
          {showDate ? `${session.serviceDate} · ` : ""}
          {clock(session.clockInAt, timeZone)} –{" "}
          {session.clockOutAt ? clock(session.clockOutAt, timeZone) : "now"}
          {overnight ? " (next day)" : ""}
        </p>
      </div>
      <div className="text-sm tabular-nums">
        <p>
          Worked <strong>{duration(workedSeconds(session, nowMs))}</strong>
        </p>
        <p className="text-[#aaa7a1]">
          Payable{" "}
          {isOpen(session) ? "when closed" : hours(session.netPayableSeconds)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <StateChip state={state} />
        {session.status === "on_break" && (
          <Chip cls="border-amber-400/40 text-amber-300">On break</Chip>
        )}
        {isAutoClosed(session) && (
          <Chip cls="border-violet-400/40 text-violet-300">
            {session.autoReview === "open"
              ? "Auto clock-out · needs review"
              : session.autoReview === "confirmed"
                ? "Auto clock-out · confirmed"
                : session.autoReview === "corrected"
                  ? "Auto clock-out · corrected"
                  : "Auto clock-out"}
          </Chip>
        )}
        {needsBreakReview(session) && (
          <Chip cls="border-amber-400/40 text-amber-300">
            Unclassified break
          </Chip>
        )}
        {session.correctionCount > 0 && (
          <Chip cls="border-white/20 text-[#aaa7a1]">Edited</Chip>
        )}
        {frozen && (
          <Chip cls="border-white/20 text-[#aaa7a1]">
            Payroll period exists
          </Chip>
        )}
      </div>
      {actions && !voided && (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="border-white/20 text-[#f6f3ed] hover:bg-white/10"
            onClick={() => actions.onEdit(session)}
            aria-label={`Edit ${session.name} ${session.serviceDate}`}
          >
            Edit
          </Button>
          <Button
            type="button"
            variant="outline"
            className="border-red-400/40 text-red-300 hover:bg-red-950/40"
            disabled={frozen}
            title={
              frozen
                ? "A payroll period exists for this month. Change it in the web app."
                : undefined
            }
            onClick={() => actions.onVoid(session)}
            aria-label={`Void ${session.name} ${session.serviceDate}`}
          >
            Void
          </Button>
        </div>
      )}
    </li>
  );
}
