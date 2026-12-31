/**
 * V2.0.16 Phase 3 -- the shared REPORT LAYOUT CONTRACT (types + pure logic).
 *
 * Frozen here so Phase 4C (report rendering) and Phase 4F (Print Management
 * settings UI) consume one definition. It is deliberately storage-free: there
 * is no preference table, no localStorage, no organization-wide default. A
 * later, separately approved package decides where a requested layout comes
 * from; this module only decides what a request MEANS for a template.
 *
 * The non-negotiable rule lives in `resolveReportLayout`: a field a template
 * marks `required` can never be hidden, no matter what the request says. It is
 * enforced here (at the render layer), not only in a settings screen, so no
 * stale saved layout, hand-edited preference or future UI can print a report
 * without its totals, identity or disclosure lines. Calculations are NOT in
 * scope: this never computes, filters or re-scopes report data.
 */

export type ReportPaper = "letter" | "a4";
export type ReportOrientation = "portrait" | "landscape";
export type ReportDensity = "standard" | "compact";

export const REPORT_PAPERS: readonly ReportPaper[] = ["letter", "a4"];
export const REPORT_ORIENTATIONS: readonly ReportOrientation[] = [
  "portrait",
  "landscape",
];
export const REPORT_DENSITIES: readonly ReportDensity[] = [
  "standard",
  "compact",
];

export type ReportFieldKind = "section" | "column" | "header" | "footer";

export type ReportFieldDefinition = {
  id: string;
  label: string;
  kind: ReportFieldKind;
  /** Required fields are always printed and can never be hidden. */
  required: boolean;
  /** Why it is required (shown beside the locked item in the UI). */
  requiredReason?: string;
  /** Optional fields start visible unless this is false. */
  defaultVisible?: boolean;
};

export type ReportTemplateDefinition = {
  id: string;
  label: string;
  fields: readonly ReportFieldDefinition[];
  papers: readonly ReportPaper[];
  orientations: readonly ReportOrientation[];
  defaultPaper: ReportPaper;
  defaultOrientation: ReportOrientation;
  defaultDensity: ReportDensity;
};

/** What a caller asks for. Every property is optional. */
export type ReportLayoutRequest = {
  paper?: ReportPaper;
  orientation?: ReportOrientation;
  density?: ReportDensity;
  /** Field ids to hide. Required and unknown ids are ignored (and reported). */
  hidden?: readonly string[];
  /** Optional field ids to show even though the template starts them off. */
  shown?: readonly string[];
  /** Preferred order of COLUMN field ids. Other kinds keep template order. */
  columnOrder?: readonly string[];
};

export type IgnoredLayoutRequest = {
  field: string;
  reason:
    | "required"
    | "unknown-field"
    | "unsupported-paper"
    | "unsupported-orientation"
    | "unsupported-density"
    | "not-a-column";
};

export type ResolvedReportLayout = {
  paper: ReportPaper;
  orientation: ReportOrientation;
  density: ReportDensity;
  /** Visible field ids, template order with columns in the resolved order. */
  visible: readonly string[];
  hidden: readonly string[];
  /** True when the result differs from the template's defaults (show a marker). */
  customized: boolean;
  ignored: readonly IgnoredLayoutRequest[];
};

function isVisibleByDefault(field: ReportFieldDefinition): boolean {
  return field.required || field.defaultVisible !== false;
}

export function resolveReportLayout(
  template: ReportTemplateDefinition,
  request: ReportLayoutRequest = {},
): ResolvedReportLayout {
  const ignored: IgnoredLayoutRequest[] = [];
  const byId = new Map(template.fields.map((field) => [field.id, field]));

  let paper = template.defaultPaper;
  if (request.paper !== undefined) {
    if (template.papers.includes(request.paper)) paper = request.paper;
    else ignored.push({ field: request.paper, reason: "unsupported-paper" });
  }
  let orientation = template.defaultOrientation;
  if (request.orientation !== undefined) {
    if (template.orientations.includes(request.orientation))
      orientation = request.orientation;
    else
      ignored.push({
        field: request.orientation,
        reason: "unsupported-orientation",
      });
  }
  let density = template.defaultDensity;
  if (request.density !== undefined) {
    if (REPORT_DENSITIES.includes(request.density)) density = request.density;
    else
      ignored.push({ field: request.density, reason: "unsupported-density" });
  }

  const requestedHidden = new Set<string>();
  for (const id of request.hidden ?? []) {
    const field = byId.get(id);
    if (!field) ignored.push({ field: id, reason: "unknown-field" });
    else if (field.required) ignored.push({ field: id, reason: "required" });
    else requestedHidden.add(id);
  }

  const requestedShown = new Set<string>();
  for (const id of request.shown ?? []) {
    if (!byId.has(id)) ignored.push({ field: id, reason: "unknown-field" });
    else requestedShown.add(id);
  }

  // Columns: apply the requested order to known columns, then append the rest
  // in template order so a partial or stale order never drops a column.
  const columns = template.fields.filter((field) => field.kind === "column");
  const orderedColumns: ReportFieldDefinition[] = [];
  for (const id of request.columnOrder ?? []) {
    const field = byId.get(id);
    if (!field) ignored.push({ field: id, reason: "unknown-field" });
    else if (field.kind !== "column")
      ignored.push({ field: id, reason: "not-a-column" });
    else if (!orderedColumns.includes(field)) orderedColumns.push(field);
  }
  for (const column of columns)
    if (!orderedColumns.includes(column)) orderedColumns.push(column);

  // Walk the template; each column slot takes the next column in resolved order.
  let columnCursor = 0;
  const ordered: ReportFieldDefinition[] = template.fields.map((field) =>
    field.kind === "column" ? orderedColumns[columnCursor++]! : field,
  );

  const visible: string[] = [];
  const hidden: string[] = [];
  for (const field of ordered) {
    // Required always wins; an explicit hide beats an explicit show.
    const shown =
      field.required ||
      (!requestedHidden.has(field.id) &&
        (requestedShown.has(field.id) || isVisibleByDefault(field)));
    (shown ? visible : hidden).push(field.id);
  }

  const defaultVisible = template.fields
    .filter(isVisibleByDefault)
    .map((field) => field.id);
  const customized =
    paper !== template.defaultPaper ||
    orientation !== template.defaultOrientation ||
    density !== template.defaultDensity ||
    visible.length !== defaultVisible.length ||
    visible.some((id) => !defaultVisible.includes(id)) ||
    ordered.some(
      (field, index) =>
        field.kind === "column" && template.fields[index]!.id !== field.id,
    );

  return { paper, orientation, density, visible, hidden, customized, ignored };
}

const PAGE_SIZE_NAME: Record<ReportPaper, string> = {
  letter: "letter",
  a4: "A4",
};

/**
 * The CSS `@page` rule for a resolved layout (injected by the print surface at
 * print time -- globals.css keeps the static Letter-portrait defaults). `name`
 * lets a rule be scoped to a named page (`page: <name>` on the document root).
 */
export function pageRuleCss(options: {
  paper: ReportPaper;
  orientation: ReportOrientation;
  name?: string;
  marginMm?: number;
}): string {
  const margin = options.marginMm ?? 12;
  if (!Number.isFinite(margin) || margin < 0 || margin > 40)
    throw new RangeError("Print margin must be between 0 and 40 mm.");
  if (options.name !== undefined && !/^[a-z][a-z0-9-]*$/i.test(options.name))
    throw new RangeError("Page name must be a plain CSS identifier.");
  const selector = options.name ? `@page ${options.name}` : "@page";
  return `${selector} { size: ${PAGE_SIZE_NAME[options.paper]} ${options.orientation}; margin: ${margin}mm; }`;
}
