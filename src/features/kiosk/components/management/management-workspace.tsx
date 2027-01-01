"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import type { KioskManagementState } from "../../data/kiosk-management-session";
import {
  isOverdue,
  type ManagedSession,
} from "../../domain/management-attendance";
import {
  AddAttendanceDialog,
  EditAttendanceDialog,
  VoidAttendanceDialog,
} from "./attendance-dialogs";
import { AttendanceView } from "./attendance-view";
import { AutoReviewView } from "./auto-review-view";
import { AutoSettingsPanel } from "./auto-settings-panel";
import { BulkView } from "./bulk-view";
import { CalendarView } from "./calendar-view";
import { DashboardView } from "./dashboard-view";
import { TimelineView } from "./timeline-view";
import { useAttendanceData } from "./use-attendance-data";

type TabId =
  | "dashboard"
  | "calendar"
  | "timeline"
  | "attendance"
  | "bulk"
  | "auto_review"
  | "settings";

/**
 * The attendance workspace for the ACTIVE workspace only. It is keyed by location by the
 * caller, so switching workspace discards every loaded record. All data and every change
 * goes through the guarded server actions; nothing here grants authority.
 */
export function ManagementWorkspace({
  state,
  onExpired,
  settings,
  hydrated,
}: {
  state: KioskManagementState;
  onExpired: () => void;
  settings: React.ReactNode;
  hydrated: boolean;
}) {
  const att = useAttendanceData(state.locationId, onExpired);
  const [tab, setTab] = React.useState<TabId>("dashboard");
  const [filter, setFilter] = React.useState<"all" | "needs_clock_out">("all");
  const [attKey, setAttKey] = React.useState(0);
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState<ManagedSession | null>(null);
  const [voiding, setVoiding] = React.useState<ManagedSession | null>(null);

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: "dashboard", label: "Dashboard" },
    { id: "calendar", label: "Calendar" },
    { id: "timeline", label: "Timeline" },
    { id: "attendance", label: "Attendance" },
    { id: "bulk", label: "Bulk management" },
    { id: "auto_review", label: "Auto clock-out review" },
    ...(state.authority === "owner"
      ? [{ id: "settings" as const, label: "Settings" }]
      : []),
  ];

  const actions = React.useMemo(
    () => ({
      onEdit: (s: ManagedSession) => setEditing(s),
      onVoid: (s: ManagedSession) => setVoiding(s),
    }),
    [],
  );

  const available = att.data && att.data.available ? att.data : null;
  const unavailable = att.data && !att.data.available ? att.data : null;
  const nowMs = available ? Date.parse(available.now) : 0;
  const overdue = available
    ? available.sessions.filter((s) => isOverdue(s, nowMs, available.today))
    : [];

  const closeDialogs = () => {
    setAdding(false);
    setEditing(null);
    setVoiding(null);
  };
  const dialogProps = available
    ? {
        timeZone: available.timeZone,
        today: available.today,
        nowMs,
        onClose: closeDialogs,
        onSaved: () => {
          closeDialogs();
          att.refresh(true);
        },
        onExpired,
      }
    : null;

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
      <nav
        aria-label="Management sections"
        className="lg:sticky lg:top-4 lg:w-52 lg:shrink-0"
      >
        <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-2">
          {tabs.map((t) => (
            <li key={t.id} className="lg:w-full">
              <Button
                type="button"
                aria-current={tab === t.id ? "page" : undefined}
                variant={tab === t.id ? "default" : "outline"}
                className={
                  "min-h-12 lg:w-full lg:justify-start lg:px-4 lg:text-left lg:text-base " +
                  (tab === t.id
                    ? "bg-[#f2a65a] text-[#1c1007] hover:bg-[#f2a65a]/90"
                    : "border-white/20 text-[#f6f3ed] hover:bg-white/10")
                }
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </Button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {tab !== "settings" && overdue.length > 0 && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-400/40 bg-red-950/30 p-4"
          >
            <p className="text-sm text-red-100">
              <strong>
                {overdue.length} {overdue.length === 1 ? "shift" : "shifts"}{" "}
                from an earlier day still{" "}
                {overdue.length === 1 ? "needs" : "need"} a clock-out.
              </strong>{" "}
              They have been open over 16 hours and are excluded from All Clock
              Out.
            </p>
            <Button
              type="button"
              variant="outline"
              className="border-red-400/50 text-red-100 hover:bg-red-950/50"
              onClick={() => {
                setFilter("needs_clock_out");
                setAttKey((k) => k + 1);
                setTab("attendance");
              }}
            >
              Review
            </Button>
          </div>
        )}

        {att.error && (
          <p
            role="alert"
            className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-300"
          >
            {att.error}
          </p>
        )}

        {tab === "settings" ? (
          <div className="flex flex-col gap-4">
            {settings}
            {state.authority === "owner" && (
              <AutoSettingsPanel
                key={state.locationId}
                onExpired={onExpired}
                hydrated={hydrated}
              />
            )}
          </div>
        ) : tab === "auto_review" ? (
          <AutoReviewView
            onExpired={onExpired}
            onOpenAttendance={() => {
              setFilter("needs_clock_out");
              setAttKey((k) => k + 1);
              setTab("attendance");
            }}
          />
        ) : unavailable ? (
          <p
            role="status"
            className="rounded-2xl border border-white/10 bg-[#141416] p-5"
          >
            {unavailable.reason === "not_internal"
              ? "TheLineup attendance is not turned on for this workspace (it uses a different attendance source), so there is nothing to manage here."
              : "The Attendance module is turned off for this workspace."}
          </p>
        ) : (
          <>
            {tab === "dashboard" && <DashboardView att={att} />}
            {tab === "calendar" && <CalendarView att={att} actions={actions} />}
            {tab === "timeline" && <TimelineView att={att} />}
            {tab === "attendance" && (
              <AttendanceView
                key={attKey}
                att={att}
                actions={actions}
                onAdd={() => setAdding(true)}
                initialFilter={filter}
              />
            )}
            {tab === "bulk" && (
              <BulkView att={att} actions={actions} onExpired={onExpired} />
            )}
          </>
        )}

        {dialogProps && adding && available && (
          <AddAttendanceDialog
            {...dialogProps}
            employees={available.employees}
          />
        )}
        {dialogProps && editing && (
          <EditAttendanceDialog {...dialogProps} session={editing} />
        )}
        {dialogProps && voiding && (
          <VoidAttendanceDialog {...dialogProps} session={voiding} />
        )}
      </div>
    </div>
  );
}
