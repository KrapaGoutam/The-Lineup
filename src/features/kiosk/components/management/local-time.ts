import {
  zonedWallTimeFromInstant,
  zonedWallTimeToInstant,
} from "@/lib/timezone";
import { formatLocalTime } from "@/features/attendance/domain/native-report";
import { formatHoursDisplay } from "@/features/attendance/domain/unified-attendance-report";
import { formatWorkedDuration } from "@/features/attendance/domain/attendance-session";

/** Workspace-local date + "HH:mm" wall time to a real instant (ISO, UTC). */
export function localToInstantIso(
  date: string,
  time: string,
  timeZone: string,
): string {
  return zonedWallTimeToInstant({ date, time, timeZone }).toISOString();
}

export function instantToLocalParts(iso: string, timeZone: string) {
  const { date, time } = zonedWallTimeFromInstant(new Date(iso), timeZone);
  return { date, time };
}

export const clock = (iso: string | null, tz: string) =>
  formatLocalTime(iso, tz);
export const hours = formatHoursDisplay;
export const duration = formatWorkedDuration;

export function weekdayLabel(isoDate: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

export function newBatchKey(): string {
  return `kiosk-${crypto.randomUUID()}`;
}
