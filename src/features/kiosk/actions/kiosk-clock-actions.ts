"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database.generated";
import {
  clearKioskSessionCookie,
  getKioskSessionCookie,
  setKioskSessionCookie,
  type KioskEmployeeSession,
} from "../data/kiosk-cookie";
import {
  verifyKioskDeviceContext,
  verifyKioskPin,
} from "../data/kiosk-pin-verification";
import {
  getActiveAttendanceSession,
  nativeBreakEnd,
  nativeBreakStart,
  nativeClockIn,
  nativeClockOut,
  type ClockOperationResponse,
} from "@/features/attendance/data/native-attendance-data";
import type { AttendanceSessionModel } from "@/features/attendance/domain/attendance-session";
import { listNativeAttendance } from "@/features/attendance/data/native-report-data";
import type { NativeReportRow } from "@/features/attendance/domain/native-report";

export type ActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: string; readonly code?: string };

/**
 * Creates an isolated client for authenticated employee RPC calls.
 * Does not write cookies or persist tokens to localStorage.
 */
function createEmployeeClient(accessToken: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error("Supabase environment variables are missing.");
  }

  return createSupabaseClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

export interface AuthenticatePinResponse {
  readonly employee: {
    readonly profileId: string;
    readonly displayName: string;
    readonly organizationId: string;
    readonly locationId: string;
    readonly roles: readonly string[];
  };
  readonly currentSession: AttendanceSessionModel | null;
}

export interface KioskActiveStatusResponse {
  readonly employee: {
    readonly profileId: string;
    readonly displayName: string;
    readonly organizationId: string;
    readonly locationId: string;
  };
  readonly currentSession: AttendanceSessionModel | null;
}

/**
 * Authenticates an employee on a paired kiosk tablet using their 4-digit PIN.
 * Failure accounting guarantees every non-completed authentication records
 * `succeeded: false` to enforce device and organization rate limits.
 */
export async function kioskAuthenticatePinAction(input: {
  readonly pin: string;
}): Promise<ActionResult<AuthenticatePinResponse>> {
  try {
    const verified = await verifyKioskPin(input, "employee");
    if (!verified.ok) return verified;
    const { device, admin, profileId, displayName, roles, accessToken } =
      verified;
    if (!accessToken)
      return {
        ok: false,
        error: "Failed to establish employee session.",
        code: "auth_failed",
      };

    // Store server-side session (3-minute TTL) with encrypted access token and opaque cookie
    const sessionPayload: Omit<KioskEmployeeSession, "expiresAt"> = {
      profileId,
      displayName,
      deviceId: device.deviceId,
      organizationId: device.organizationId,
      locationId: device.locationId,
      accessToken: accessToken,
    };
    await setKioskSessionCookie(admin, sessionPayload);

    // Query active attendance session
    const employeeClient = createEmployeeClient(accessToken);
    const sessionRes = await getActiveAttendanceSession(employeeClient, {
      locationId: device.locationId,
      profileId,
    });

    return {
      ok: true,
      data: {
        employee: {
          profileId,
          displayName,
          organizationId: device.organizationId,
          locationId: device.locationId,
          roles,
        },
        currentSession: sessionRes.ok ? sessionRes.data : null,
      },
    };
  } catch (err: unknown) {
    console.error("kioskAuthenticatePinAction unexpected error", err);
    return {
      ok: false,
      error: "An unexpected error occurred during PIN authentication.",
    };
  }
}

/**
 * Returns the current active session state for the employee on the kiosk.
 * Zero JWT/tokens are ever serialized or returned to the browser.
 */
export async function kioskGetActiveStatusAction(): Promise<
  ActionResult<KioskActiveStatusResponse>
> {
  try {
    const deviceCheck = await verifyKioskDeviceContext();
    if (!deviceCheck.ok) {
      return { ok: false, error: deviceCheck.error, code: deviceCheck.code };
    }

    const session = await getKioskSessionCookie(deviceCheck.admin);
    if (
      !session ||
      session.deviceId !== deviceCheck.device.deviceId ||
      session.locationId !== deviceCheck.device.locationId
    ) {
      await clearKioskSessionCookie(deviceCheck.admin);
      return {
        ok: false,
        error: "No active employee session.",
        code: "session_expired",
      };
    }

    const employeeClient = createEmployeeClient(session.accessToken);
    const sessionRes = await getActiveAttendanceSession(employeeClient, {
      locationId: session.locationId,
      profileId: session.profileId,
    });

    return {
      ok: true,
      data: {
        employee: {
          profileId: session.profileId,
          displayName: session.displayName,
          organizationId: session.organizationId,
          locationId: session.locationId,
        },
        currentSession: sessionRes.ok ? sessionRes.data : null,
      },
    };
  } catch (err: unknown) {
    console.error("kioskGetActiveStatusAction error", err);
    return { ok: false, error: "Failed to fetch attendance status." };
  }
}

/**
 * Executes a clock-in operation for the authenticated kiosk employee.
 */
export async function kioskClockInAction(input?: {
  readonly notes?: string | null;
  readonly idempotencyKey?: string | null;
}): Promise<ActionResult<ClockOperationResponse>> {
  try {
    const deviceCheck = await verifyKioskDeviceContext();
    if (!deviceCheck.ok) {
      return { ok: false, error: deviceCheck.error, code: deviceCheck.code };
    }

    const session = await getKioskSessionCookie(deviceCheck.admin);
    if (
      !session ||
      session.deviceId !== deviceCheck.device.deviceId ||
      session.locationId !== deviceCheck.device.locationId
    ) {
      await clearKioskSessionCookie(deviceCheck.admin);
      return {
        ok: false,
        error: "Session expired. Please re-enter your PIN.",
        code: "session_expired",
      };
    }

    const employeeClient = createEmployeeClient(session.accessToken);
    const res = await nativeClockIn(employeeClient, {
      locationId: session.locationId,
      profileId: session.profileId,
      notes: input?.notes ?? null,
      idempotencyKey: input?.idempotencyKey ?? null,
    });

    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }

    return { ok: true, data: res.data };
  } catch (err: unknown) {
    console.error("kioskClockInAction unexpected error", err);
    return { ok: false, error: "Failed to clock in." };
  }
}

/**
 * Executes a clock-out operation for the authenticated kiosk employee.
 */
export async function kioskClockOutAction(input?: {
  readonly notes?: string | null;
  readonly idempotencyKey?: string | null;
}): Promise<ActionResult<ClockOperationResponse>> {
  try {
    const deviceCheck = await verifyKioskDeviceContext();
    if (!deviceCheck.ok) {
      return { ok: false, error: deviceCheck.error, code: deviceCheck.code };
    }

    const session = await getKioskSessionCookie(deviceCheck.admin);
    if (
      !session ||
      session.deviceId !== deviceCheck.device.deviceId ||
      session.locationId !== deviceCheck.device.locationId
    ) {
      await clearKioskSessionCookie(deviceCheck.admin);
      return {
        ok: false,
        error: "Session expired. Please re-enter your PIN.",
        code: "session_expired",
      };
    }

    const employeeClient = createEmployeeClient(session.accessToken);
    const res = await nativeClockOut(employeeClient, {
      locationId: session.locationId,
      profileId: session.profileId,
      notes: input?.notes ?? null,
      idempotencyKey: input?.idempotencyKey ?? null,
    });

    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }

    return { ok: true, data: res.data };
  } catch (err: unknown) {
    console.error("kioskClockOutAction unexpected error", err);
    return { ok: false, error: "Failed to clock out." };
  }
}

/**
 * Starts a break for the authenticated kiosk employee.
 */
export async function kioskBreakStartAction(input?: {
  readonly idempotencyKey?: string | null;
}): Promise<ActionResult<ClockOperationResponse>> {
  try {
    const deviceCheck = await verifyKioskDeviceContext();
    if (!deviceCheck.ok) {
      return { ok: false, error: deviceCheck.error, code: deviceCheck.code };
    }

    const session = await getKioskSessionCookie(deviceCheck.admin);
    if (
      !session ||
      session.deviceId !== deviceCheck.device.deviceId ||
      session.locationId !== deviceCheck.device.locationId
    ) {
      await clearKioskSessionCookie(deviceCheck.admin);
      return {
        ok: false,
        error: "Session expired. Please re-enter your PIN.",
        code: "session_expired",
      };
    }

    const employeeClient = createEmployeeClient(session.accessToken);
    const res = await nativeBreakStart(employeeClient, {
      locationId: session.locationId,
      profileId: session.profileId,
      idempotencyKey: input?.idempotencyKey ?? null,
    });

    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }

    return { ok: true, data: res.data };
  } catch (err: unknown) {
    console.error("kioskBreakStartAction unexpected error", err);
    return { ok: false, error: "Failed to start break." };
  }
}

/**
 * Ends a break for the authenticated kiosk employee.
 */
export async function kioskBreakEndAction(input?: {
  readonly idempotencyKey?: string | null;
}): Promise<ActionResult<ClockOperationResponse>> {
  try {
    const deviceCheck = await verifyKioskDeviceContext();
    if (!deviceCheck.ok) {
      return { ok: false, error: deviceCheck.error, code: deviceCheck.code };
    }

    const session = await getKioskSessionCookie(deviceCheck.admin);
    if (
      !session ||
      session.deviceId !== deviceCheck.device.deviceId ||
      session.locationId !== deviceCheck.device.locationId
    ) {
      await clearKioskSessionCookie(deviceCheck.admin);
      return {
        ok: false,
        error: "Session expired. Please re-enter your PIN.",
        code: "session_expired",
      };
    }

    const employeeClient = createEmployeeClient(session.accessToken);
    const res = await nativeBreakEnd(employeeClient, {
      locationId: session.locationId,
      profileId: session.profileId,
      idempotencyKey: input?.idempotencyKey ?? null,
    });

    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }

    return { ok: true, data: res.data };
  } catch (err: unknown) {
    console.error("kioskBreakEndAction unexpected error", err);
    return { ok: false, error: "Failed to end break." };
  }
}

/**
 * Fetches monthly attendance history for the currently authenticated employee ONLY.
 */
export async function kioskGetEmployeeReportAction(input: {
  readonly year: number;
  readonly month: number; // 1-12
}): Promise<ActionResult<{ readonly rows: readonly NativeReportRow[] }>> {
  try {
    const deviceCheck = await verifyKioskDeviceContext();
    if (!deviceCheck.ok) {
      return { ok: false, error: deviceCheck.error, code: deviceCheck.code };
    }

    const session = await getKioskSessionCookie(deviceCheck.admin);
    if (
      !session ||
      session.deviceId !== deviceCheck.device.deviceId ||
      session.locationId !== deviceCheck.device.locationId
    ) {
      await clearKioskSessionCookie(deviceCheck.admin);
      return {
        ok: false,
        error: "Session expired. Please re-enter your PIN.",
        code: "session_expired",
      };
    }

    const year = Math.floor(input.year);
    const month = Math.floor(input.month);
    if (year < 2020 || year > 2100 || month < 1 || month > 12) {
      return { ok: false, error: "Invalid year or month." };
    }

    // Determine start and end date for service_date YYYY-MM-DD
    const paddedMonth = String(month).padStart(2, "0");
    const startDate = `${year}-${paddedMonth}-01`;
    const lastDayOfMonth = new Date(year, month, 0).getDate();
    const endDate = `${year}-${paddedMonth}-${String(lastDayOfMonth).padStart(2, "0")}`;

    const employeeClient = createEmployeeClient(session.accessToken);
    const reportRes = await listNativeAttendance(employeeClient, {
      locationId: session.locationId,
      profileId: session.profileId, // Strict filter to this employee only
      startDate,
      endDate,
      timeZone: deviceCheck.device.timeZone,
    });

    if (!reportRes.ok) {
      return { ok: false, error: reportRes.error };
    }

    // Strict defense-in-depth: ensure no foreign profile row is ever included
    const isolatedRows = reportRes.rows.filter(
      (r) => r.profileId === session.profileId,
    );

    return { ok: true, data: { rows: isolatedRows } };
  } catch (err: unknown) {
    console.error("kioskGetEmployeeReportAction unexpected error", err);
    return { ok: false, error: "Failed to fetch attendance history." };
  }
}

/**
 * Clears the active employee session immediately (for Done/Finish button or inactivity timeout).
 */
export async function kioskClearSessionAction(): Promise<
  ActionResult<{ readonly success: true }>
> {
  try {
    const admin = createAdminClient();
    await clearKioskSessionCookie(admin);
    return { ok: true, data: { success: true } };
  } catch (err: unknown) {
    console.error("kioskClearSessionAction error", err);
    return { ok: false, error: "Failed to clear session." };
  }
}
