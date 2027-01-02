/**
 * V2.0.16 Phase 4F -- the report templates Print Management can configure.
 *
 * Each template is a `ReportTemplateDefinition` from the Phase 3 layout
 * contract. The Reporting Center template lists its sections and the
 * attendance-detail columns a user may hide; every other print surface is a
 * fixed-layout statement, so its template only carries page setup (paper,
 * orientation, density) and no hideable fields. What is REQUIRED is decided
 * here, once, and enforced by `resolveReportLayout` at render time.
 */
import type {
  ReportFieldDefinition,
  ReportTemplateDefinition,
} from "@/components/print/report-layout";

const base = {
  papers: ["letter", "a4"],
  orientations: ["portrait", "landscape"],
  defaultPaper: "letter",
  defaultOrientation: "portrait",
  defaultDensity: "standard",
} as const;

const section = (
  id: string,
  label: string,
  required: boolean,
  requiredReason?: string,
): ReportFieldDefinition => ({
  id,
  label,
  kind: "section",
  required,
  ...(requiredReason ? { requiredReason } : {}),
});

const column = (
  id: string,
  label: string,
  required: boolean,
  requiredReason?: string,
): ReportFieldDefinition => ({
  id,
  label,
  kind: "column",
  required,
  ...(requiredReason ? { requiredReason } : {}),
});

export const REPORTING_CENTER_TEMPLATE: ReportTemplateDefinition = {
  id: "reporting-center",
  label: "Reporting Center report",
  ...base,
  fields: [
    section(
      "cover",
      "Cover page",
      true,
      "Identity, period, generated date and the confidentiality disclosure",
    ),
    section("summary", "Summary totals", true, "Authoritative totals"),
    section("register", "Employee register", false),
    section(
      "statements",
      "Employee statements",
      true,
      "Balances, payment status and lock / confirmation disclosures",
    ),
    section("attendance", "Attendance details", false),
    section("ledger", "Payments and adjustments ledger", false),
    column("attendance.date", "Date", true, "Identifies the shift"),
    column("attendance.branch", "Organization · Branch", false),
    column("attendance.in", "In", true, "Shift start"),
    column("attendance.out", "Out", true, "Shift end"),
    column("attendance.hours", "Hours", true, "Counted hours"),
    column("attendance.source", "Source", false),
    column(
      "attendance.notes",
      "Notes",
      true,
      "Corrections, missing punches and not-counted disclosures",
    ),
  ],
};

const pageOnly = (id: string, label: string): ReportTemplateDefinition => ({
  id,
  label,
  ...base,
  fields: [],
});

export const PRINT_TEMPLATES: readonly ReportTemplateDefinition[] = [
  REPORTING_CENTER_TEMPLATE,
  pageOnly("payroll-statement", "Payroll statement"),
  {
    id: "attendance-report",
    label: "Attendance report",
    ...base,
    fields: [
      column("attendance-report.date", "Date", true, "Identifies the shift"),
      column("attendance-report.day", "Day of week", false),
      column("attendance-report.in", "Clock in", true, "Shift start"),
      column("attendance-report.out", "Clock out", true, "Shift end"),
      column(
        "attendance-report.hours",
        "Hours",
        true,
        "Counted hours and total",
      ),
    ],
  },
  pageOnly("tips-report", "Tips report"),
  {
    id: "kiosk-timesheet",
    label: "Kiosk timesheet",
    ...base,
    fields: [
      column("kiosk-timesheet.date", "Date", true, "Identifies the shift"),
      column("kiosk-timesheet.status", "Status", false),
      column("kiosk-timesheet.in", "Clock in", true, "Shift start"),
      column("kiosk-timesheet.out", "Clock out", true, "Shift end"),
      column("kiosk-timesheet.break", "Break", false),
      column("kiosk-timesheet.worked", "Worked", true, "Counted time"),
    ],
  },
];

export function templateById(id: string): ReportTemplateDefinition | undefined {
  return PRINT_TEMPLATES.find((template) => template.id === id);
}
