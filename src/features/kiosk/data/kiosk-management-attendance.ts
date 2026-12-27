import "server-only";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { managementCredentials } from "./kiosk-management-session";

const breakSchema = z.object({
  id: z.number(),
  start: z.string(),
  end: z.string().nullable(),
  seconds: z.number().nullable(),
  classification: z.enum(["unclassified", "paid", "unpaid"]),
});

const sessionSchema = z.object({
  id: z.uuid(),
  profileId: z.uuid(),
  name: z.string(),
  serviceDate: z.string(),
  status: z.enum([
    "active",
    "on_break",
    "completed",
    "auto_clocked_out",
    "voided",
  ]),
  clockInAt: z.string(),
  clockOutAt: z.string().nullable(),
  grossSeconds: z.number().nullable(),
  breakSeconds: z.number(),
  paidBreakSeconds: z.number(),
  unpaidBreakSeconds: z.number(),
  unclassifiedBreakSeconds: z.number(),
  openBreakCount: z.number(),
  netPayableSeconds: z.number().nullable(),
  version: z.number(),
  correctionCount: z.number(),
  payrollFrozen: z.boolean(),
  autoClosed: z.boolean(),
  autoReview: z
    .enum(["open", "confirmed", "corrected", "acknowledged"])
    .nullable(),
  autoDeadlineAt: z.string().nullable(),
  autoProcessedAt: z.string().nullable(),
  breaks: z.array(breakSchema),
});

const readSchema = z.discriminatedUnion("available", [
  z.object({
    available: z.literal(true),
    authority: z.enum(["owner", "manager"]),
    locationId: z.uuid(),
    timeZone: z.string(),
    now: z.string(),
    today: z.string(),
    from: z.string(),
    to: z.string(),
    sessions: z.array(sessionSchema),
    truncated: z.boolean(),
    autoEnabled: z.boolean(),
    employees: z.array(z.object({ id: z.uuid(), name: z.string() })),
  }),
  z.object({
    available: z.literal(false),
    reason: z.enum(["not_internal", "module_disabled"]),
    authority: z.enum(["owner", "manager"]),
    locationId: z.uuid(),
    timeZone: z.string(),
  }),
]);

export type AttendanceReadResult = z.infer<typeof readSchema>;
export type AttendanceReadAvailable = Extract<
  AttendanceReadResult,
  { available: true }
>;

export const attendanceWriteItemSchemas = {
  add: z.object({
    profileId: z.uuid(),
    serviceDate: z.iso.date(),
    clockInAt: z.iso.datetime({ offset: true }),
    clockOutAt: z.iso.datetime({ offset: true }).nullable().optional(),
  }),
  update: z.object({
    sessionId: z.uuid(),
    expectedVersion: z.number().int().min(1),
    clockInAt: z.iso.datetime({ offset: true }).optional(),
    clockOutAt: z.iso.datetime({ offset: true }).optional(),
    breaks: z
      .array(
        z.object({
          id: z.number().int(),
          pay_classification: z.enum(["unclassified", "paid", "unpaid"]),
        }),
      )
      .max(50)
      .optional(),
  }),
  void: z.object({
    sessionId: z.uuid(),
    expectedVersion: z.number().int().min(1),
  }),
  clock_out: z.object({
    sessionId: z.uuid(),
    expectedVersion: z.number().int().min(1),
  }),
} as const;

export type AttendanceWriteOperation = keyof typeof attendanceWriteItemSchemas;

export interface AttendanceWriteFailure {
  readonly code:
    | "session_expired"
    | "period_frozen"
    | "overdue"
    | "stale"
    | "forbidden"
    | "invalid"
    | "conflict"
    | "unavailable";
  readonly message: string;
  /** 1-based position of the failing item when a batch was rejected. */
  readonly row?: number;
}

export type AttendanceReadOutcome =
  | { ok: true; data: AttendanceReadResult }
  | { ok: false; code: "session_expired" | "unavailable" | "invalid" };

export async function readManagementAttendance(input: {
  from: string;
  to: string;
  interactive: boolean;
}): Promise<AttendanceReadOutcome> {
  const credentials = await managementCredentials();
  if (!credentials) return { ok: false, code: "session_expired" };
  const { data, error } = await createAdminClient().rpc(
    "kiosk_management_attendance_read",
    {
      ...credentials,
      p_from: input.from,
      p_to: input.to,
      p_interactive: input.interactive,
    },
  );
  if (error) {
    return {
      ok: false,
      code: error.code === "22023" ? "invalid" : "unavailable",
    };
  }
  if (data === null) return { ok: false, code: "session_expired" };
  const parsed = readSchema.safeParse(data);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, code: "unavailable" };
}

const FRIENDLY: Record<string, string> = {
  "42501": "This record is not available in the current workspace.",
};

/** Maps a database error from the guarded write function to a stable result. */
export function mapAttendanceWriteError(error: {
  code?: string;
  message?: string;
}): AttendanceWriteFailure {
  const raw = error.message ?? "";
  const match = /^ROW:(\d+):([\s\S]*)$/.exec(raw);
  const row = match ? Number(match[1]) : undefined;
  const text = (match ? match[2] : raw).trim();
  const base = (code: AttendanceWriteFailure["code"], message: string) =>
    ({ code, message, ...(row ? { row } : {}) }) as AttendanceWriteFailure;
  if (text.startsWith("PERIOD_FROZEN"))
    return base(
      "period_frozen",
      "A payroll period already exists for this employee and month. Make this change in the web app.",
    );
  if (text.startsWith("OVERDUE"))
    return base(
      "overdue",
      "This shift has been open too long to close automatically. Use Edit and enter the real end time.",
    );
  if (error.code === "P0004")
    return base(
      "stale",
      "This record changed since you opened it. Reload and review it again.",
    );
  if (error.code === "23P01") return base("conflict", text);
  if (error.code === "42501") return base("forbidden", FRIENDLY["42501"]);
  if (error.code === "22023" || error.code === "55000")
    return base("invalid", text || "This change is not allowed.");
  return base("unavailable", "Attendance service unavailable. Try again.");
}

export type AttendanceWriteOutcome =
  | { ok: true; count: number }
  | { ok: false; failure: AttendanceWriteFailure };

export async function writeManagementAttendance(input: {
  operation: AttendanceWriteOperation;
  items: unknown[];
  reason: string | null;
  batchKey: string;
}): Promise<AttendanceWriteOutcome> {
  const credentials = await managementCredentials();
  if (!credentials)
    return {
      ok: false,
      failure: {
        code: "session_expired",
        message: "Management access expired. Sign in again.",
      },
    };
  const { data, error } = await createAdminClient().rpc(
    "kiosk_management_attendance_write",
    {
      ...credentials,
      p_operation: input.operation,
      p_items: input.items as never,
      p_reason: input.reason as string,
      p_batch_key: input.batchKey,
    },
  );
  if (error) return { ok: false, failure: mapAttendanceWriteError(error) };
  if (data === null)
    return {
      ok: false,
      failure: {
        code: "session_expired",
        message: "Management access expired. Sign in again.",
      },
    };
  const count = (data as { count?: number }).count;
  return { ok: true, count: typeof count === "number" ? count : 0 };
}
