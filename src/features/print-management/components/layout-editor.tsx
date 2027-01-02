"use client";

import { ArrowDown, ArrowUp, Lock } from "lucide-react";

import {
  resolveReportLayout,
  type ReportLayoutRequest,
  type ReportTemplateDefinition,
} from "@/components/print/report-layout";
import { SegmentedControl } from "@/components/ui/segmented-control";

/**
 * One editor for a template's layout request, used by Settings -> Print
 * Management (saved per browser) and by the Reporting Center's "Customize
 * print" popover (this print only). It only edits a `ReportLayoutRequest`;
 * what it MEANS -- required fields, supported paper, order -- is decided by
 * `resolveReportLayout`, so the editor and the rendered report cannot drift.
 */
export function LayoutEditor({
  template,
  request,
  onChange,
  idPrefix,
}: {
  template: ReportTemplateDefinition;
  request: ReportLayoutRequest;
  onChange: (next: ReportLayoutRequest) => void;
  idPrefix: string;
}) {
  const layout = resolveReportLayout(template, request);
  const fieldsById = new Map(template.fields.map((f) => [f.id, f]));
  const sections = template.fields.filter((f) => f.kind === "section");
  // Columns in their RESOLVED order so the arrows move what is on screen.
  const orderedColumns = layout.visible
    .concat(layout.hidden)
    .map((id) => fieldsById.get(id)!)
    .filter((f) => f.kind === "column");
  const columnIds = orderedColumns.map((c) => c.id);

  function setVisible(id: string, visible: boolean) {
    const hidden = new Set(layout.hidden);
    if (visible) hidden.delete(id);
    else hidden.add(id);
    onChange({ ...request, hidden: [...hidden], shown: [] });
  }
  function move(id: string, delta: -1 | 1) {
    const index = columnIds.indexOf(id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= columnIds.length) return;
    const next = [...columnIds];
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange({ ...request, columnOrder: next });
  }

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            Paper
          </p>
          <SegmentedControl
            label="Paper size"
            value={layout.paper}
            onValueChange={(paper) => onChange({ ...request, paper })}
            options={template.papers.map((p) => ({
              value: p,
              label: p === "a4" ? "A4" : "Letter",
            }))}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            Orientation
          </p>
          <SegmentedControl
            label="Orientation"
            value={layout.orientation}
            onValueChange={(orientation) =>
              onChange({ ...request, orientation })
            }
            options={template.orientations.map((o) => ({
              value: o,
              label: o === "portrait" ? "Portrait" : "Landscape",
            }))}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            Density
          </p>
          <SegmentedControl
            label="Density"
            value={layout.density}
            onValueChange={(density) => onChange({ ...request, density })}
            options={[
              { value: "standard", label: "Standard" },
              { value: "compact", label: "Compact" },
            ]}
          />
        </div>
      </div>

      {sections.length > 0 ? (
        <fieldset className="space-y-1">
          <legend className="text-muted-foreground pb-1 text-xs font-semibold tracking-wide uppercase">
            Sections
          </legend>
          {sections.map((field) => (
            <FieldRow
              key={field.id}
              inputId={`${idPrefix}-${field.id}`}
              label={field.label}
              required={field.required}
              reason={field.requiredReason}
              checked={!layout.hidden.includes(field.id)}
              onCheckedChange={(checked) => setVisible(field.id, checked)}
            />
          ))}
        </fieldset>
      ) : null}

      {orderedColumns.length > 0 ? (
        <fieldset className="space-y-1">
          <legend className="text-muted-foreground pb-1 text-xs font-semibold tracking-wide uppercase">
            {template.id === "reporting-center"
              ? "Attendance detail columns"
              : "Table columns"}
          </legend>
          {orderedColumns.map((field, index) => (
            <FieldRow
              key={field.id}
              inputId={`${idPrefix}-${field.id}`}
              label={field.label}
              required={field.required}
              reason={field.requiredReason}
              checked={!layout.hidden.includes(field.id)}
              onCheckedChange={(checked) => setVisible(field.id, checked)}
              trailing={
                template.id !== "reporting-center" ? null : (
                  <span className="flex gap-1">
                    <button
                      type="button"
                      className="border-input hover:bg-muted grid size-9 place-items-center rounded-lg border disabled:opacity-40"
                      aria-label={`Move ${field.label} column up`}
                      disabled={index === 0}
                      onClick={() => move(field.id, -1)}
                    >
                      <ArrowUp className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="border-input hover:bg-muted grid size-9 place-items-center rounded-lg border disabled:opacity-40"
                      aria-label={`Move ${field.label} column down`}
                      disabled={index === orderedColumns.length - 1}
                      onClick={() => move(field.id, 1)}
                    >
                      <ArrowDown className="size-4" aria-hidden />
                    </button>
                  </span>
                )
              }
            />
          ))}
        </fieldset>
      ) : null}

      {template.fields.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          This report has a fixed layout. Only page setup can be changed;
          nothing on the page can be hidden.
        </p>
      ) : null}
    </div>
  );
}

function FieldRow({
  inputId,
  label,
  required,
  reason,
  checked,
  onCheckedChange,
  trailing,
}: {
  inputId: string;
  label: string;
  required: boolean;
  reason?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="border-border flex min-h-11 items-center gap-3 border-b py-1 last:border-b-0">
      <input
        id={inputId}
        type="checkbox"
        className="size-5 shrink-0 accent-[var(--primary)]"
        checked={required ? true : checked}
        disabled={required}
        onChange={(event) => onCheckedChange(event.target.checked)}
      />
      <label htmlFor={inputId} className="min-w-0 flex-1 text-sm">
        <span className="font-medium">{label}</span>
        {required ? (
          <span className="text-muted-foreground ml-2 inline-flex items-center gap-1 text-xs">
            <Lock className="size-3" aria-hidden />
            Required{reason ? ` · ${reason}` : ""}
          </span>
        ) : null}
      </label>
      {trailing}
    </div>
  );
}
