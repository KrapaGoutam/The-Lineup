"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, Printer, RotateCcw } from "lucide-react";

import {
  resolveReportLayout,
  type ReportLayoutRequest,
} from "@/components/print/report-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ReportDocument } from "@/features/reporting/components/report-document";

import { PRINT_TEMPLATES, templateById } from "../domain/templates";
import { sampleReport } from "../domain/sample-report";
import { LayoutEditor } from "./layout-editor";
import {
  usePrintLayout,
  usePrintPreferenceActions,
  useStoredPrintRequest,
} from "./print-layout-provider";

/**
 * Settings -> Print Management (PM-A..C). Configures per-BROWSER defaults for
 * the approved report templates. Nothing is sent to a server; the same
 * resolved layout drives the preview, the saved default, and every report the
 * person prints from this browser.
 */
export function PrintManagementPage({ onBack }: { onBack: () => void }) {
  const [templateId, setTemplateId] = useState(PRINT_TEMPLATES[0]!.id);
  const template = templateById(templateId)!;
  const stored = useStoredPrintRequest(templateId);
  const { save, reset, canSave } = usePrintPreferenceActions(templateId);
  const [draft, setDraft] = useState<{
    id: string;
    request: ReportLayoutRequest;
  } | null>(null);
  const [notice, setNotice] = useState("");

  // The draft belongs to one template; switching template discards it.
  const request = useMemo<ReportLayoutRequest>(
    () => (draft && draft.id === templateId ? draft.request : (stored ?? {})),
    [draft, templateId, stored],
  );
  const dirty = draft !== null && draft.id === templateId;
  const layout = useMemo(
    () => resolveReportLayout(template, request),
    [template, request],
  );
  const savedLayout = usePrintLayout(templateId);
  const report = useMemo(() => sampleReport(), []);

  function onSave() {
    const ok = save(request);
    setNotice(
      ok
        ? "Saved as your default for this browser."
        : "Could not save in this browser. Your layout is unchanged.",
    );
    if (ok) setDraft(null);
  }
  function onReset() {
    reset();
    setDraft(null);
    setNotice("Reset to the standard layout.");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button
          variant="secondary"
          size="icon"
          onClick={onBack}
          aria-label="Back"
        >
          <ArrowLeft aria-hidden="true" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
            Print Management
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Page setup and optional sections for printed reports. Saved in this
            browser only.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader>
              <h2 className="font-semibold">Report template</h2>
            </CardHeader>
            <CardContent>
              <div
                role="radiogroup"
                aria-label="Report template"
                className="space-y-1"
              >
                {PRINT_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={t.id === templateId}
                    onClick={() => {
                      setTemplateId(t.id);
                      setNotice("");
                    }}
                    className={
                      "flex min-h-11 w-full items-center rounded-xl border px-3 text-left text-sm font-medium " +
                      (t.id === templateId
                        ? "border-primary bg-primary/10"
                        : "border-border hover:bg-muted")
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <h2 className="font-semibold">Layout</h2>
              {layout.customized ? (
                <span
                  data-testid="pm-customized"
                  className="bg-inset border-border rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                >
                  Customized
                </span>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-5">
              <LayoutEditor
                template={template}
                request={request}
                idPrefix="pm"
                onChange={(next) => {
                  setDraft({ id: templateId, request: next });
                  setNotice("");
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={onSave} disabled={!canSave || !dirty}>
                  Save as my default
                </Button>
                <Button
                  variant="secondary"
                  onClick={onReset}
                  disabled={!stored && !dirty}
                >
                  <RotateCcw aria-hidden /> Reset to default
                </Button>
              </div>
              {!canSave ? (
                <p className="text-muted-foreground text-xs">
                  Sign in to save a default for this browser.
                </p>
              ) : null}
              {notice ? (
                <p role="status" className="text-sm">
                  {notice}
                </p>
              ) : null}
              <p className="text-muted-foreground text-xs">
                Required items (identity, period, totals, balances and
                disclosures) can never be hidden. You can also change the layout
                for a single print from the report itself.
              </p>
            </CardContent>
          </Card>
        </div>

        <Card className="min-w-0 self-start lg:sticky lg:top-24">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <h2 className="font-semibold">Preview</h2>
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
              <Printer className="size-3.5" aria-hidden />
              {layout.paper === "a4" ? "A4" : "Letter"} · {layout.orientation} ·{" "}
              {layout.density}
            </span>
          </CardHeader>
          <CardContent>
            {templateId === "reporting-center" ? (
              <div
                data-testid="pm-preview"
                role="region"
                aria-label="Report preview"
                tabIndex={0}
                className="bg-inset max-h-[70vh] overflow-auto rounded-xl p-3"
              >
                <p className="text-muted-foreground pb-2 text-xs">
                  Sample data. The real report renderer, with this layout
                  applied.
                </p>
                <div className="[width:142%] origin-top-left scale-[0.7]">
                  <ReportDocument
                    report={report}
                    view="combined"
                    layout={layout}
                  />
                </div>
              </div>
            ) : (
              <div
                data-testid="pm-preview"
                className="bg-inset rounded-xl p-4 text-sm"
              >
                <div
                  className={
                    "mx-auto rounded-sm border bg-white shadow-sm " +
                    (layout.orientation === "landscape"
                      ? "aspect-[1.414/1] w-full max-w-md"
                      : "aspect-[1/1.414] w-full max-w-[16rem]")
                  }
                  aria-label={`${layout.paper === "a4" ? "A4" : "Letter"} ${layout.orientation} page`}
                />
                <p className="text-muted-foreground mt-3 text-center text-xs">
                  {template.label}: a fixed-layout statement. Page setup applies
                  whenever it is printed from this browser; open the report to
                  see it.
                </p>
              </div>
            )}
            {dirty ? (
              <p className="text-muted-foreground mt-2 text-xs">
                Unsaved changes. Printed reports still use your saved default (
                {savedLayout.paper === "a4" ? "A4" : "Letter"},{" "}
                {savedLayout.orientation}).
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
