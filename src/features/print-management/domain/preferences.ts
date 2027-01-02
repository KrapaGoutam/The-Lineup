/**
 * V2.0.16 Phase 4F -- per-browser print preferences (PM-C).
 *
 * Storage is the browser only: no table, no server call, no organization-wide
 * default. The key includes the signed-in profile id, so two people who share
 * a device never see each other's layout, and a value is only ever a
 * `ReportLayoutRequest` that `resolveReportLayout` re-validates at render time
 * (required fields can never be hidden, unknown ids and unsupported paper are
 * dropped) -- a hand-edited or stale entry cannot produce an unsafe report.
 */
import {
  REPORT_DENSITIES,
  REPORT_ORIENTATIONS,
  REPORT_PAPERS,
  type ReportLayoutRequest,
} from "@/components/print/report-layout";

export const PRINT_PREFS_PREFIX = "tl.print.v1";

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function printPrefsKey(
  profileId: string | null | undefined,
  templateId: string,
): string | null {
  if (!profileId || !SAFE_ID.test(profileId) || !SAFE_ID.test(templateId))
    return null;
  return `${PRINT_PREFS_PREFIX}.${profileId}.${templateId}`;
}

function strings(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const list = value.filter(
    (item): item is string => typeof item === "string" && item.length <= 64,
  );
  return list.slice(0, 64);
}

/** Parses untrusted stored JSON into a request; anything malformed yields `null`. */
export function parsePrintPrefs(
  raw: string | null,
): ReportLayoutRequest | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  const request: {
    -readonly [K in keyof ReportLayoutRequest]: ReportLayoutRequest[K];
  } = {};
  if (
    typeof record.paper === "string" &&
    (REPORT_PAPERS as readonly string[]).includes(record.paper)
  )
    request.paper = record.paper as ReportLayoutRequest["paper"];
  if (
    typeof record.orientation === "string" &&
    (REPORT_ORIENTATIONS as readonly string[]).includes(record.orientation)
  )
    request.orientation =
      record.orientation as ReportLayoutRequest["orientation"];
  if (
    typeof record.density === "string" &&
    (REPORT_DENSITIES as readonly string[]).includes(record.density)
  )
    request.density = record.density as ReportLayoutRequest["density"];
  const hidden = strings(record.hidden);
  if (hidden) request.hidden = hidden;
  const shown = strings(record.shown);
  if (shown) request.shown = shown;
  const columnOrder = strings(record.columnOrder);
  if (columnOrder) request.columnOrder = columnOrder;
  return request;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function loadPrintPrefs(
  storage: StorageLike | null,
  profileId: string | null | undefined,
  templateId: string,
): ReportLayoutRequest | null {
  const key = printPrefsKey(profileId, templateId);
  if (!storage || !key) return null;
  try {
    return parsePrintPrefs(storage.getItem(key));
  } catch {
    return null;
  }
}

export function savePrintPrefs(
  storage: StorageLike | null,
  profileId: string | null | undefined,
  templateId: string,
  request: ReportLayoutRequest,
): boolean {
  const key = printPrefsKey(profileId, templateId);
  if (!storage || !key) return false;
  try {
    storage.setItem(key, JSON.stringify(request));
    return true;
  } catch {
    return false;
  }
}

export function clearPrintPrefs(
  storage: StorageLike | null,
  profileId: string | null | undefined,
  templateId: string,
): void {
  const key = printPrefsKey(profileId, templateId);
  if (!storage || !key) return;
  try {
    storage.removeItem(key);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}

export function browserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
