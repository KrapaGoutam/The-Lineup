"use server";

import { z } from "zod";
import {
  attendanceWriteItemSchemas,
  readManagementAttendance,
  writeManagementAttendance,
  type AttendanceReadResult,
  type AttendanceWriteFailure,
} from "../data/kiosk-management-attendance";
import type { ActionResult } from "./kiosk-clock-actions";

const readInput = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** Background refreshes must not extend the idle timer. */
  interactive: z.boolean().default(true),
});

/** Without a range the call is a probe for the workspace time zone and local "today". */
export async function kioskAttendanceReadAction(
  input: unknown,
): Promise<ActionResult<AttendanceReadResult>> {
  const parsed = readInput.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Invalid attendance request." };
  const probe = new Date().toISOString().slice(0, 10);
  const from = parsed.data.from ?? probe;
  const to = parsed.data.to ?? from;
  try {
    const result = await readManagementAttendance({
      from,
      to,
      interactive: parsed.data.interactive,
    });
    if (result.ok) return { ok: true, data: result.data };
    return result.code === "session_expired"
      ? {
          ok: false,
          error: "Management access expired or is no longer authorized.",
          code: "session_expired",
        }
      : {
          ok: false,
          error:
            result.code === "invalid"
              ? "That date range is not supported."
              : "Attendance service unavailable. Try again.",
          code: result.code,
        };
  } catch {
    return {
      ok: false,
      error: "Attendance service unavailable. Try again.",
      code: "unavailable",
    };
  }
}

const reasonSchema = z.string().trim().min(3).max(500);
const batchKeySchema = z.string().trim().min(8).max(100);

const writeInput = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("add"),
    items: z.array(attendanceWriteItemSchemas.add).min(1).max(50),
    reason: reasonSchema,
    batchKey: batchKeySchema,
  }),
  z.object({
    operation: z.literal("update"),
    items: z.array(attendanceWriteItemSchemas.update).min(1).max(50),
    reason: reasonSchema,
    batchKey: batchKeySchema,
  }),
  z.object({
    operation: z.literal("void"),
    items: z.array(attendanceWriteItemSchemas.void).min(1).max(50),
    reason: reasonSchema,
    batchKey: batchKeySchema,
  }),
  z.object({
    operation: z.literal("clock_out"),
    items: z.array(attendanceWriteItemSchemas.clock_out).min(1).max(200),
    reason: z.string().trim().max(500).nullable().optional(),
    batchKey: batchKeySchema,
  }),
]);

export type KioskAttendanceWriteInput = z.input<typeof writeInput>;

/** One transaction: every item succeeds or none does. */
export async function kioskAttendanceWriteAction(
  input: unknown,
): Promise<
  ActionResult<{ count: number }> & { failure?: AttendanceWriteFailure }
> {
  const parsed = writeInput.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Check the highlighted fields and try again." };
  try {
    const result = await writeManagementAttendance({
      operation: parsed.data.operation,
      items: parsed.data.items,
      reason: parsed.data.reason ?? null,
      batchKey: parsed.data.batchKey,
    });
    if (result.ok) return { ok: true, data: { count: result.count } };
    const { failure } = result;
    return {
      ok: false,
      error: failure.row
        ? `Row ${failure.row}: ${failure.message}`
        : failure.message,
      code: failure.code,
      failure,
    };
  } catch {
    return {
      ok: false,
      error: "Attendance service unavailable. Try again.",
      code: "unavailable",
    };
  }
}
