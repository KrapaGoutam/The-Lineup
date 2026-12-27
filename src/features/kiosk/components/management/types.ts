import type { AttendanceReadAvailable } from "../../data/kiosk-management-attendance";
import type { ManagedSession } from "../../domain/management-attendance";
import type { useAttendanceData } from "./use-attendance-data";

export type AttendanceData = ReturnType<typeof useAttendanceData>;

export interface AttendanceViewProps {
  readonly att: AttendanceData;
}

/** Edit and Void are owned by the workspace so every screen shares the same dialogs. */
export interface SessionActions {
  readonly onEdit: (session: ManagedSession) => void;
  readonly onVoid: (session: ManagedSession) => void;
}

export type AvailableData = AttendanceReadAvailable;
