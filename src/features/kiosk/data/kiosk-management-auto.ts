import "server-only";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { managementCredentials } from "./kiosk-management-session";

// V2.0.14 Phase 3. Every function here calls a service-only database function that derives
// the actor from the management session row and re-checks live authority, workspace,
// attendance mode, module state and payroll protection. The browser supplies no identity.

const timeText = z.string().regex(/^\d{2}:\d{2}$/);

const scheduleDay = z.object({
  weekday: z.number().int().min(1).max(7),
  fallback: timeText.nullable(),
  deadline: timeText,
});

export type AutoScheduleDay = z.infer<typeof scheduleDay>;

const settingsSchema = z.union([
  z.object({ forbidden: z.literal(true) }),
  z.object({
    available: z.boolean(),
    reason: z.string().nullable().optional(),
    locationId: z.uuid(),
    timeZone: z.string(),
    today: z.string(),
    enabled: z.boolean(),
    enabledAt: z.string().nullable(),
    revision: z.number(),
    schedule: z.array(scheduleDay),
    globalEnabled: z.boolean(),
    jobRegistered: z.boolean(),
    openReviewCount: z.number(),
  }),
]);
export type AutoSettingsResult = z.infer<typeof settingsSchema>;
export type AutoSettings = Exclude<AutoSettingsResult, { forbidden: true }>;

const previewSchema = z.union([
  z.object({ forbidden: z.literal(true) }),
  z.object({ available: z.literal(false), reason: z.string().nullable() }),
  z.object({
    available: z.literal(true),
    configured: z.boolean(),
    enabled: z.boolean(),
    enabledAt: z.string().nullable().optional(),
    now: z.string(),
    rows: z.array(
      z.object({
        sessionId: z.uuid(),
        profileId: z.uuid(),
        name: z.string(),
        serviceDate: z.string(),
        status: z.string(),
        clockInAt: z.string(),
        fallback: z.string().nullable(),
        deadline: z.string().nullable(),
        deadlineAt: z.string().nullable(),
        proposedClockOutAt: z.string().nullable(),
        due: z.boolean(),
        verdict: z.enum(["close", "exception", "skip"]),
        reason: z.string().nullable(),
        alreadyRouted: z.string().nullable(),
      }),
    ),
  }),
]);
export type AutoPreviewResult = z.infer<typeof previewSchema>;

const reviewItem = z.object({
  id: z.number(),
  sessionId: z.uuid(),
  profileId: z.uuid(),
  name: z.string(),
  serviceDate: z.string(),
  outcome: z.enum(["closed", "exception"]),
  reason: z.string().nullable(),
  reviewState: z.enum(["open", "confirmed", "corrected", "acknowledged"]),
  deadlineAt: z.string().nullable(),
  processedAt: z.string().nullable(),
  recordedClockOutAt: z.string().nullable(),
  fallback: z.string().nullable(),
  deadline: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  resolvedBy: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  correctedClockOutAt: z.string().nullable(),
  sessionStatus: z.string(),
  sessionVersion: z.number(),
  clockInAt: z.string(),
  clockOutAt: z.string().nullable(),
  payrollFrozen: z.boolean(),
});
export type AutoReviewItem = z.infer<typeof reviewItem>;

const reviewSchema = z.discriminatedUnion("available", [
  z.object({
    available: z.literal(true),
    authority: z.enum(["owner", "manager"]),
    locationId: z.uuid(),
    timeZone: z.string(),
    openCount: z.number(),
    items: z.array(reviewItem),
  }),
  z.object({
    available: z.literal(false),
    reason: z.string().nullable(),
    authority: z.enum(["owner", "manager"]),
  }),
]);
export type AutoReviewResult = z.infer<typeof reviewSchema>;

export interface AutoFailure {
  readonly code:
    | "session_expired"
    | "forbidden"
    | "stale"
    | "period_frozen"
    | "invalid"
    | "unavailable";
  readonly message: string;
}

export type AutoOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; failure: AutoFailure };

const expired: AutoOutcome<never> = {
  ok: false,
  failure: {
    code: "session_expired",
    message: "Management access expired. Sign in again.",
  },
};

const UNAVAILABLE: AutoFailure = {
  code: "unavailable",
  message: "Automatic clock-out service unavailable. Try again.",
};

/** Messages the database functions author for people; anything else is never shown. */
const CURATED = [
  "Invalid weekday or time",
  "The schedule must contain",
  "Each weekday 1 to 7",
  "Times are set to the minute",
  "Times must be within one day",
  "The recorded clock-out time cannot be later",
  "Set at least one recorded clock-out time",
  "A schedule is required",
  "Attendance is not available",
  "These settings were changed",
  "This item was already resolved",
  "Confirm or correct the automatic clock-out",
  "Only an automatic clock-out can be confirmed",
  "A corrected clock-out time is required",
  "A reason of 3 to 500 characters",
  "A key of 8 to 100 characters",
  "Notes are too long",
  "Unsupported action",
  "This attendance record was changed",
];

/** Maps a guarded database error to a stable, user-safe failure. */
export function mapAutoError(error: {
  code?: string;
  message?: string;
}): AutoFailure {
  const text = (error.message ?? "").trim();
  if (text.startsWith("PERIOD_FROZEN"))
    return {
      code: "period_frozen",
      message:
        "A payroll period already exists for this employee and month. Make this change in the web app.",
    };
  if (error.code === "P0004")
    return {
      code: "stale",
      message: "This changed since you opened it. Reload and review it again.",
    };
  if (error.code === "42501")
    return {
      code: "forbidden",
      message: "This record is not available in the current workspace.",
    };
  if (error.code === "22023" || error.code === "55000")
    return {
      code: "invalid",
      message: CURATED.some((known) => text.startsWith(known))
        ? text
        : "This change is not allowed.",
    };
  return UNAVAILABLE;
}

async function call<T>(
  fn: string,
  extra: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<AutoOutcome<T>> {
  const credentials = await managementCredentials();
  if (!credentials) return expired;
  const { data, error } = await createAdminClient().rpc(
    fn as never,
    { ...credentials, ...extra } as never,
  );
  if (error) return { ok: false, failure: mapAutoError(error) };
  if (data === null) return expired;
  const parsed = schema.safeParse(data);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, failure: UNAVAILABLE };
}

export function readAutoSettings() {
  return call("kiosk_management_auto_settings_read", {}, settingsSchema);
}

export function previewAutoClockOut() {
  return call("kiosk_management_auto_preview", {}, previewSchema);
}

const writeResult = z.union([
  z.object({ forbidden: z.literal(true) }),
  z.object({ unchanged: z.literal(true), revision: z.number() }),
  z.object({
    revision: z.number(),
    enabled: z.boolean(),
    scheduleChanged: z.boolean(),
  }),
]);
export type AutoWriteResult = z.infer<typeof writeResult>;

export function writeAutoSettings(input: {
  enabled: boolean;
  schedule: AutoScheduleDay[] | null;
  expectedRevision: number;
}) {
  return call(
    "kiosk_management_auto_settings_write",
    {
      p_enabled: input.enabled,
      p_schedule: input.schedule,
      p_expected_revision: input.expectedRevision,
    },
    writeResult,
  );
}

export function readAutoReview(input: {
  state: "open" | "resolved";
  interactive: boolean;
}) {
  return call(
    "kiosk_management_auto_review_read",
    { p_state: input.state, p_interactive: input.interactive },
    reviewSchema,
  );
}

const resolveResult = z.object({
  itemId: z.number(),
  reviewState: z.enum(["confirmed", "corrected", "acknowledged"]),
});
export type AutoResolveResult = z.infer<typeof resolveResult>;

export function resolveAutoReview(input: {
  itemId: number;
  action: "confirm" | "correct" | "acknowledge";
  expectedVersion: number | null;
  clockOutAt: string | null;
  reason: string | null;
  key: string;
}) {
  return call(
    "kiosk_management_auto_review_resolve",
    {
      p_item_id: input.itemId,
      p_action: input.action,
      p_expected_version: input.expectedVersion,
      p_clock_out_at: input.clockOutAt,
      p_reason: input.reason,
      p_key: input.key,
    },
    resolveResult,
  );
}
