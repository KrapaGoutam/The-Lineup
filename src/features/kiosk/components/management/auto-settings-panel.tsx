"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  kioskAutoPreviewAction,
  kioskAutoSettingsReadAction,
  kioskAutoSettingsWriteAction,
} from "../../actions/kiosk-management-auto-actions";
import type {
  AutoPreviewResult,
  AutoSettings,
} from "../../data/kiosk-management-auto";
import {
  copyDay,
  formatWallTime,
  hasAnyFallback,
  normalizeSchedule,
  reasonText,
  scheduleEquals,
  validateSchedule,
  verdictLabel,
  weekdayName,
  WEEKDAY_NAMES,
  type ScheduleDay,
} from "../../domain/auto-clock-out";
import { clock } from "./local-time";

const card = "rounded-2xl border border-white/10 bg-[#141416] p-5";
const outlineBtn = "border-white/20 text-[#f6f3ed] hover:bg-white/10";
const primaryBtn = "bg-[#f2a65a] text-[#1c1007] hover:bg-[#f2a65a]/90";

/**
 * Owner-only. Edits the weekly schedule for the ACTIVE workspace. Two different times per
 * day: the RECORDED time is what appears on the timecard; the CHECK time is only when the
 * system looks for shifts that are still open.
 */
export function AutoSettingsPanel({
  onExpired,
  hydrated,
}: {
  onExpired: () => void;
  hydrated: boolean;
}) {
  const [settings, setSettings] = React.useState<AutoSettings | null>(null);
  const [forbidden, setForbidden] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [enabled, setEnabled] = React.useState(false);
  const [schedule, setSchedule] = React.useState<ScheduleDay[]>([]);
  const [copySource, setCopySource] = React.useState<number | null>(null);
  const [copyTargets, setCopyTargets] = React.useState<number[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [error, setError] = React.useState("");
  const [preview, setPreview] = React.useState<AutoPreviewResult | null>(null);
  const [previewing, setPreviewing] = React.useState(false);
  const busy = React.useRef(false);
  const expired = React.useRef(onExpired);
  React.useEffect(() => {
    expired.current = onExpired;
  }, [onExpired]);

  const loadSeq = React.useRef(0);
  const load = React.useCallback(async () => {
    // Only the newest read may replace what the owner is editing (a slower, older read must not).
    const id = ++loadSeq.current;
    const result = await kioskAutoSettingsReadAction();
    if (id !== loadSeq.current) return;
    if (!result.ok) {
      if (result.code === "session_expired") expired.current();
      else setLoadError(result.error);
      return;
    }
    if ("forbidden" in result.data) {
      setForbidden(true);
      return;
    }
    setLoadError("");
    setSettings(result.data);
    setEnabled(result.data.enabled);
    setSchedule(normalizeSchedule(result.data.schedule));
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial async load of an external system
    void load();
  }, [load]);

  if (forbidden)
    return (
      <p role="status" className={card}>
        Only the owner can change automatic clock-out settings.
      </p>
    );
  if (loadError)
    return (
      <p role="alert" className={`${card} text-red-300`}>
        {loadError}
      </p>
    );
  if (!settings) return <p role="status">Loading automatic clock-out…</p>;
  if (!settings.available)
    return (
      <p role="status" className={card}>
        Automatic clock-out is not available here because TheLineup attendance
        is not turned on for this workspace.
      </p>
    );

  const errors = validateSchedule(schedule);
  const invalid = Object.keys(errors).length > 0;
  const savedSchedule = normalizeSchedule(settings.schedule);
  const dirty =
    enabled !== settings.enabled || !scheduleEquals(schedule, savedSchedule);
  const needsFallback = enabled && !hasAnyFallback(schedule);

  function patch(weekday: number, change: Partial<ScheduleDay>) {
    setMessage("");
    setSchedule((rows) =>
      rows.map((r) => (r.weekday === weekday ? { ...r, ...change } : r)),
    );
  }

  async function save() {
    if (busy.current || !settings) return;
    busy.current = true;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await kioskAutoSettingsWriteAction({
        enabled,
        schedule,
        expectedRevision: settings.revision,
      });
      if (!result.ok) {
        if (result.code === "session_expired") expired.current();
        else setError(result.error);
        if (result.code === "stale") await load();
        return;
      }
      if ("forbidden" in result.data) {
        setForbidden(true);
        return;
      }
      setPreview(null);
      await load();
      setMessage(
        "unchanged" in result.data
          ? "Nothing changed."
          : "Saved. Changes apply to shifts closed from the next scheduled day on.",
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function runPreview() {
    setPreviewing(true);
    setError("");
    try {
      const result = await kioskAutoPreviewAction();
      if (!result.ok) {
        if (result.code === "session_expired") expired.current();
        else setError(result.error);
        return;
      }
      if ("forbidden" in result.data) {
        setForbidden(true);
        return;
      }
      setPreview(result.data);
    } finally {
      setPreviewing(false);
    }
  }

  function applyCopy() {
    if (copySource === null) return;
    setMessage("");
    setSchedule((rows) => copyDay(rows, copySource, copyTargets));
    setCopySource(null);
    setCopyTargets([]);
  }

  const serviceOff = !settings.globalEnabled || !settings.jobRegistered;

  return (
    <section aria-labelledby="auto-h" className={`${card} flex flex-col gap-4`}>
      <div>
        <h2 id="auto-h" className="text-xl font-semibold">
          Automatic clock-out
        </h2>
        <p className="mt-1 text-sm text-[#aaa7a1]">
          Closes shifts that were left open. The time written on the timecard is
          always the <strong>recorded time</strong> you set below, never the
          moment the system ran. A closed shift stays unapproved for payroll
          until a manager or owner confirms or corrects it. Times are in this
          workspace&apos;s time zone ({settings.timeZone}).
        </p>
      </div>

      {serviceOff && (
        <p
          role="status"
          className="rounded-xl border border-amber-400/30 bg-amber-950/20 p-3 text-sm text-amber-200"
        >
          The automatic clock-out service is not running yet. You can save these
          settings now; nothing will be closed until the service is switched on.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-medium" id="auto-enable-label">
            Automatic clock-out for this workspace
          </p>
          <p className="text-sm text-[#aaa7a1]">
            {enabled
              ? "On. Shifts already open when this was first turned on are never closed automatically."
              : "Off. Nothing is closed automatically."}
          </p>
        </div>
        <Button
          role="switch"
          aria-checked={enabled}
          aria-labelledby="auto-enable-label"
          variant={enabled ? "default" : "outline"}
          className={enabled ? primaryBtn : outlineBtn}
          disabled={!hydrated || saving}
          onClick={() => {
            setMessage("");
            setEnabled(!enabled);
          }}
        >
          {enabled ? "On" : "Off"}
        </Button>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label="Weekly schedule"
        className="overflow-x-auto"
      >
        <table className="w-full min-w-[34rem] text-left text-sm">
          <caption className="sr-only">
            Weekly automatic clock-out schedule
          </caption>
          <thead className="text-[#aaa7a1]">
            <tr>
              <th scope="col" className="py-2 pr-3 font-medium">
                Day
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Recorded as clock-out
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Checked at
              </th>
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">Copy</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {schedule.map((d) => {
              const name = weekdayName(d.weekday);
              const e = errors[d.weekday];
              return (
                <tr key={d.weekday} className="border-t border-white/10">
                  <th scope="row" className="py-2 pr-3 font-medium">
                    {name}
                  </th>
                  <td className="py-2 pr-3 align-top">
                    <Input
                      type="time"
                      aria-label={`${name} recorded clock-out time`}
                      aria-invalid={e?.fallback ? true : undefined}
                      aria-describedby={
                        e?.fallback ? `auto-err-${d.weekday}-f` : undefined
                      }
                      value={d.fallback ?? ""}
                      disabled={saving}
                      onChange={(ev) =>
                        patch(d.weekday, {
                          fallback: ev.target.value || null,
                        })
                      }
                    />
                    {d.fallback === null && (
                      <p className="mt-1 text-xs text-[#aaa7a1]">
                        No automatic clock-out
                      </p>
                    )}
                    {e?.fallback && (
                      <p
                        id={`auto-err-${d.weekday}-f`}
                        className="mt-1 text-xs text-red-300"
                      >
                        {e.fallback}
                      </p>
                    )}
                  </td>
                  <td className="py-2 pr-3 align-top">
                    <Input
                      type="time"
                      aria-label={`${name} check time`}
                      aria-invalid={e?.deadline ? true : undefined}
                      aria-describedby={
                        e?.deadline ? `auto-err-${d.weekday}-d` : undefined
                      }
                      value={d.deadline}
                      required
                      disabled={saving}
                      onChange={(ev) =>
                        patch(d.weekday, { deadline: ev.target.value })
                      }
                    />
                    {e?.deadline && (
                      <p
                        id={`auto-err-${d.weekday}-d`}
                        className="mt-1 text-xs text-red-300"
                      >
                        {e.deadline}
                      </p>
                    )}
                  </td>
                  <td className="py-2 align-top">
                    <Button
                      type="button"
                      variant="outline"
                      className={outlineBtn}
                      disabled={saving}
                      aria-expanded={copySource === d.weekday}
                      aria-label={`Copy ${name} times to other days`}
                      onClick={() => {
                        setCopySource(
                          copySource === d.weekday ? null : d.weekday,
                        );
                        setCopyTargets([]);
                      }}
                    >
                      Copy to…
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[#aaa7a1]">
        “Checked at” is when the system looks for shifts still open for that
        service day (default 11:59 PM). It may run a few minutes later, but the
        time recorded on the timecard is always the recorded time. Both times
        belong to the same day.
      </p>

      {copySource !== null && (
        <fieldset className="rounded-xl border border-white/15 p-3">
          <legend className="px-1 text-sm font-medium">
            Copy {weekdayName(copySource)}&apos;s times (
            {formatWallTime(
              schedule.find((d) => d.weekday === copySource)?.fallback ?? null,
            )}{" "}
            recorded, checked at{" "}
            {formatWallTime(
              schedule.find((d) => d.weekday === copySource)?.deadline ?? null,
            )}
            ) to
          </legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {WEEKDAY_NAMES.map((n, i) => {
              const day = i + 1;
              if (day === copySource) return null;
              return (
                <label key={day} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={copyTargets.includes(day)}
                    onChange={(ev) =>
                      setCopyTargets((t) =>
                        ev.target.checked
                          ? [...t, day]
                          : t.filter((x) => x !== day),
                      )
                    }
                  />
                  {n}
                </label>
              );
            })}
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              type="button"
              className={primaryBtn}
              disabled={copyTargets.length === 0}
              onClick={applyCopy}
            >
              Apply to selected days
            </Button>
            <Button
              type="button"
              variant="outline"
              className={outlineBtn}
              onClick={() => {
                setCopySource(null);
                setCopyTargets([]);
              }}
            >
              Cancel
            </Button>
          </div>
          <p className="mt-2 text-xs text-[#aaa7a1]">
            Only the two times are copied. Nothing is saved until you press
            Save.
          </p>
        </fieldset>
      )}

      {needsFallback && (
        <p role="alert" className="text-sm text-red-300">
          Set a recorded clock-out time for at least one day before turning
          automatic clock-out on.
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-300"
        >
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-emerald-300">
          {message}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          className={primaryBtn}
          disabled={!hydrated || saving || !dirty || invalid || needsFallback}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : "Save settings"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={outlineBtn}
          disabled={!hydrated || previewing || dirty}
          title={dirty ? "Save your changes first" : undefined}
          onClick={() => void runPreview()}
        >
          {previewing ? "Checking…" : "Preview what would happen now"}
        </Button>
        {settings.openReviewCount > 0 && (
          <span className="text-sm text-amber-300">
            {settings.openReviewCount} awaiting review
          </span>
        )}
      </div>

      {preview && "available" in preview && (
        <PreviewResult preview={preview} timeZone={settings.timeZone} />
      )}
    </section>
  );
}

function PreviewResult({
  preview,
  timeZone,
}: {
  preview: Extract<AutoPreviewResult, { available: boolean }>;
  timeZone: string;
}) {
  if (!preview.available)
    return <p role="status">Preview is not available for this workspace.</p>;
  return (
    <div
      className="rounded-xl border border-white/10 bg-[#0f0f11] p-3"
      aria-live="polite"
    >
      <h3 className="font-medium">Projection — nothing was changed</h3>
      <p className="text-xs text-[#aaa7a1]">
        This shows what the next run would do with the shifts open right now, as
        of the moment you pressed the button. The real run may differ if
        anything changes before then.
        {!preview.enabled && " Automatic clock-out is currently off."}
      </p>
      {preview.rows.length === 0 ? (
        <p className="mt-2 text-sm">No open shifts would be affected.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {preview.rows.map((r) => (
            <li
              key={r.sessionId}
              className="rounded-lg border border-white/10 p-2 text-sm"
            >
              <p className="font-medium">
                {r.name} · {r.serviceDate}
              </p>
              <p className="text-[#aaa7a1]">
                Clocked in {clock(r.clockInAt, timeZone)}
                {r.proposedClockOutAt &&
                  ` · would be recorded at ${clock(r.proposedClockOutAt, timeZone)}`}
              </p>
              <p>
                {verdictLabel(r.verdict, r.alreadyRouted)}
                {r.verdict !== "close" && r.reason
                  ? ` — ${reasonText(r.reason)}`
                  : ""}
              </p>
              {!r.due && (
                <p className="text-xs text-[#aaa7a1]">
                  Not due yet
                  {r.deadlineAt
                    ? ` (checked at ${clock(r.deadlineAt, timeZone)})`
                    : ""}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
