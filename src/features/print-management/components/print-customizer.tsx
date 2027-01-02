"use client";

import { Settings2 } from "lucide-react";

import type { ReportLayoutRequest } from "@/components/print/report-layout";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";

import { templateById } from "../domain/templates";
import { LayoutEditor } from "./layout-editor";
import {
  usePrintPreferenceActions,
  useStoredPrintRequest,
} from "./print-layout-provider";

/**
 * Per-print customization for a report surface. Changes apply to the next
 * print only and are held by the caller (`override`); "Save as my default"
 * writes the same request to this browser's Print Management preference.
 */
export function PrintCustomizer({
  templateId,
  override,
  onOverride,
}: {
  templateId: string;
  override: ReportLayoutRequest | null;
  onOverride: (next: ReportLayoutRequest | null) => void;
}) {
  const template = templateById(templateId)!;
  const stored = useStoredPrintRequest(templateId);
  const { save, canSave } = usePrintPreferenceActions(templateId);
  const request = override ?? stored ?? {};
  return (
    <Popover
      label="Customize print"
      triggerContent={
        <>
          <Settings2 aria-hidden /> Customize print
          {override ? (
            <span className="bg-primary size-2 rounded-full" aria-hidden />
          ) : null}
        </>
      }
      panelClassName="w-[min(26rem,calc(100vw-2rem))] p-4"
    >
      <div className="space-y-4" data-testid="print-customizer">
        <p className="text-muted-foreground text-xs">
          Applies to this print only unless you save it.
        </p>
        <LayoutEditor
          template={template}
          request={request}
          idPrefix="pc"
          onChange={onOverride}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={!override}
            onClick={() => onOverride(null)}
          >
            Use my default
          </Button>
          <Button
            size="sm"
            disabled={!canSave || !override}
            onClick={() => {
              if (override && save(override)) onOverride(null);
            }}
          >
            Save as my default
          </Button>
        </div>
      </div>
    </Popover>
  );
}
