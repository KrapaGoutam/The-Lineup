"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  pageRuleCss,
  resolveReportLayout,
  type ReportLayoutRequest,
  type ResolvedReportLayout,
} from "@/components/print/report-layout";

import {
  browserStorage,
  clearPrintPrefs,
  loadPrintPrefs,
  savePrintPrefs,
} from "../domain/preferences";
import { templateById } from "../domain/templates";

/**
 * The signed-in profile whose per-browser preferences apply. Without a
 * provider (or with no profile) every report uses its template defaults, so a
 * surface rendered outside a verified session can never read someone's layout.
 */
const PrintProfileContext = createContext<string | null>(null);

export function PrintLayoutProvider({
  profileId,
  children,
}: {
  profileId: string | null | undefined;
  children: ReactNode;
}) {
  return (
    <PrintProfileContext.Provider value={profileId ?? null}>
      {children}
    </PrintProfileContext.Provider>
  );
}

export function usePrintProfileId(): string | null {
  return useContext(PrintProfileContext);
}

// A tiny change signal so a saved preference shows up in every mounted report
// surface immediately (same tab) and across tabs (storage event).
const listeners = new Set<() => void>();
let version = 0;
function notify() {
  version += 1;
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The stored request for this profile + template (null = template defaults). */
export function useStoredPrintRequest(
  templateId: string,
): ReportLayoutRequest | null {
  const profileId = usePrintProfileId();
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      const storage = browserStorage();
      const request = loadPrintPrefs(storage, profileId, templateId);
      return request ? `${version}:${JSON.stringify(request)}` : "";
    },
    () => "",
  );
  return useMemo(
    () =>
      raw
        ? (JSON.parse(raw.slice(raw.indexOf(":") + 1)) as ReportLayoutRequest)
        : null,
    [raw],
  );
}

export function usePrintPreferenceActions(templateId: string) {
  const profileId = usePrintProfileId();
  const save = useCallback(
    (request: ReportLayoutRequest) => {
      const ok = savePrintPrefs(
        browserStorage(),
        profileId,
        templateId,
        request,
      );
      notify();
      return ok;
    },
    [profileId, templateId],
  );
  const reset = useCallback(() => {
    clearPrintPrefs(browserStorage(), profileId, templateId);
    notify();
  }, [profileId, templateId]);
  return { save, reset, canSave: profileId !== null };
}

/**
 * The layout a surface must render: stored per-browser preference (if any),
 * overridden by a one-off `override` (per-print customization that is never
 * stored), resolved through the contract so required fields always survive.
 */
export function usePrintLayout(
  templateId: string,
  override?: ReportLayoutRequest | null,
): ResolvedReportLayout {
  const stored = useStoredPrintRequest(templateId);
  return useMemo(() => {
    const template = templateById(templateId);
    if (!template) throw new Error(`Unknown print template "${templateId}"`);
    return resolveReportLayout(template, override ?? stored ?? {});
  }, [templateId, stored, override]);
}

/**
 * Injects the `@page` rules for a resolved layout. Rendered only while a
 * report surface is mounted, so the paper choice never leaks onto other
 * screens. The unnamed rule serves the legacy print surfaces; the named
 * `report` rule serves the Reporting Center document.
 */
export function ReportPageSetup({ layout }: { layout: ResolvedReportLayout }) {
  const css = [
    pageRuleCss({
      paper: layout.paper,
      orientation: layout.orientation,
      marginMm: 8,
    }),
    pageRuleCss({
      paper: layout.paper,
      orientation: layout.orientation,
      name: "report",
      marginMm: 12,
    }),
    // Optional columns of fixed-layout statements: hide by data-pcol. Only ids
    // matching the safe pattern are emitted; required ids can never be in
    // `layout.hidden` (resolveReportLayout enforces that).
    ...layout.hidden
      .filter((id) => /^[a-z0-9.-]+$/.test(id))
      .map((id) => `[data-pcol="${id}"]{display:none !important}`),
  ].join("\n");
  return (
    <style
      data-print-page-setup=""
      data-paper={layout.paper}
      data-orientation={layout.orientation}
    >
      {css}
    </style>
  );
}

/** Page setup for a fixed-layout surface: reads the stored layout itself. */
export function ReportPageSetupFor({ templateId }: { templateId: string }) {
  const layout = usePrintLayout(templateId);
  return <ReportPageSetup layout={layout} />;
}

export function useOneOffOverride() {
  return useState<ReportLayoutRequest | null>(null);
}
