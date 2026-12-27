"use server";

import { z } from "zod";
import {
  previewAutoClockOut,
  readAutoReview,
  readAutoSettings,
  resolveAutoReview,
  writeAutoSettings,
  type AutoFailure,
  type AutoPreviewResult,
  type AutoResolveResult,
  type AutoReviewResult,
  type AutoSettingsResult,
  type AutoWriteResult,
} from "../data/kiosk-management-auto";

/** Failures keep their stable code so the screen can react (expired, stale, forbidden). */
export type AutoActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: AutoFailure["code"] };

function fail(failure: AutoFailure): AutoActionResult<never> {
  return { ok: false, error: failure.message, code: failure.code };
}

const unavailable: AutoActionResult<never> = {
  ok: false,
  error: "Automatic clock-out service unavailable. Try again.",
  code: "unavailable",
};

const invalid: AutoActionResult<never> = {
  ok: false,
  error: "Check the highlighted fields and try again.",
  code: "invalid",
};

export async function kioskAutoSettingsReadAction(): Promise<
  AutoActionResult<AutoSettingsResult>
> {
  try {
    const r = await readAutoSettings();
    return r.ok ? r : fail(r.failure);
  } catch {
    return unavailable;
  }
}

export async function kioskAutoPreviewAction(): Promise<
  AutoActionResult<AutoPreviewResult>
> {
  try {
    const r = await previewAutoClockOut();
    return r.ok ? r : fail(r.failure);
  } catch {
    return unavailable;
  }
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const writeInput = z.object({
  enabled: z.boolean(),
  /** Null leaves the schedule untouched (an on/off change only). */
  schedule: z
    .array(
      z.object({
        weekday: z.number().int().min(1).max(7),
        fallback: time.nullable(),
        deadline: time,
      }),
    )
    .length(7)
    .nullable(),
  expectedRevision: z.number().int().min(0),
});

export async function kioskAutoSettingsWriteAction(
  input: unknown,
): Promise<AutoActionResult<AutoWriteResult>> {
  const parsed = writeInput.safeParse(input);
  if (!parsed.success) return invalid;
  try {
    const r = await writeAutoSettings(parsed.data);
    return r.ok ? r : fail(r.failure);
  } catch {
    return unavailable;
  }
}

const reviewInput = z.object({
  state: z.enum(["open", "resolved"]).default("open"),
  /** Background refreshes must not extend the idle timer. */
  interactive: z.boolean().default(true),
});

export async function kioskAutoReviewReadAction(
  input: unknown,
): Promise<AutoActionResult<AutoReviewResult>> {
  const parsed = reviewInput.safeParse(input ?? {});
  if (!parsed.success) return invalid;
  try {
    const r = await readAutoReview(parsed.data);
    return r.ok ? r : fail(r.failure);
  } catch {
    return unavailable;
  }
}

const resolveInput = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("confirm"),
    itemId: z.number().int().positive(),
    expectedVersion: z.number().int().min(1),
    key: z.string().trim().min(8).max(100),
    reason: z.string().trim().max(500).nullable().optional(),
  }),
  z.object({
    action: z.literal("correct"),
    itemId: z.number().int().positive(),
    expectedVersion: z.number().int().min(1),
    clockOutAt: z.iso.datetime({ offset: true }),
    reason: z.string().trim().min(3).max(500),
    key: z.string().trim().min(8).max(100),
  }),
  z.object({
    action: z.literal("acknowledge"),
    itemId: z.number().int().positive(),
    reason: z.string().trim().min(3).max(500),
    key: z.string().trim().min(8).max(100),
  }),
]);

export async function kioskAutoReviewResolveAction(
  input: unknown,
): Promise<AutoActionResult<AutoResolveResult>> {
  const parsed = resolveInput.safeParse(input);
  if (!parsed.success) return invalid;
  const v = parsed.data;
  try {
    const r = await resolveAutoReview({
      itemId: v.itemId,
      action: v.action,
      expectedVersion: v.action === "acknowledge" ? null : v.expectedVersion,
      clockOutAt: v.action === "correct" ? v.clockOutAt : null,
      reason: v.reason ?? null,
      key: v.key,
    });
    return r.ok ? r : fail(r.failure);
  } catch {
    return unavailable;
  }
}
