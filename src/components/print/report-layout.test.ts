import { describe, expect, it } from "vitest";

import {
  pageRuleCss,
  resolveReportLayout,
  type ReportTemplateDefinition,
} from "./report-layout";

const template: ReportTemplateDefinition = {
  id: "payroll-statement",
  label: "Payroll statement",
  papers: ["letter", "a4"],
  orientations: ["portrait"],
  defaultPaper: "letter",
  defaultOrientation: "portrait",
  defaultDensity: "standard",
  fields: [
    {
      id: "employee",
      label: "Employee",
      kind: "header",
      required: true,
      requiredReason: "Identity",
    },
    { id: "date", label: "Date", kind: "column", required: true },
    { id: "hours", label: "Hours", kind: "column", required: false },
    { id: "rate", label: "Rate", kind: "column", required: false },
    {
      id: "notes",
      label: "Notes",
      kind: "column",
      required: false,
      defaultVisible: false,
    },
    {
      id: "balance",
      label: "Final balance",
      kind: "footer",
      required: true,
      requiredReason: "Total",
    },
    { id: "signature", label: "Signature", kind: "section", required: false },
  ],
};

describe("resolveReportLayout", () => {
  it("returns the template defaults for an empty request", () => {
    const layout = resolveReportLayout(template);
    expect(layout).toMatchObject({
      paper: "letter",
      orientation: "portrait",
      density: "standard",
      customized: false,
    });
    expect(layout.visible).toEqual([
      "employee",
      "date",
      "hours",
      "rate",
      "balance",
      "signature",
    ]);
    expect(layout.hidden).toEqual(["notes"]);
    expect(layout.ignored).toEqual([]);
  });

  it("NEVER hides a required field, however it is requested", () => {
    const layout = resolveReportLayout(template, {
      hidden: ["employee", "date", "balance", "hours"],
    });
    expect(layout.visible).toEqual(
      expect.arrayContaining(["employee", "date", "balance"]),
    );
    expect(layout.hidden).toEqual(["hours", "notes"]);
    expect(
      layout.ignored.filter((i) => i.reason === "required").map((i) => i.field),
    ).toEqual(["employee", "date", "balance"]);
  });

  it("hides optional fields and flags the layout as customized", () => {
    const layout = resolveReportLayout(template, {
      hidden: ["rate", "signature"],
    });
    expect(layout.visible).not.toContain("rate");
    expect(layout.visible).not.toContain("signature");
    expect(layout.customized).toBe(true);
  });

  it("lets a request show an optional field that starts off, and an explicit hide beats a show", () => {
    expect(
      resolveReportLayout(template, { shown: ["notes"] }).visible,
    ).toContain("notes");
    expect(
      resolveReportLayout(template, { shown: ["notes"], hidden: ["notes"] })
        .visible,
    ).not.toContain("notes");
  });

  it("reorders columns without dropping any and keeps non-columns in place", () => {
    const layout = resolveReportLayout(template, {
      columnOrder: ["rate", "date"],
    });
    expect(layout.visible).toEqual([
      "employee",
      "rate",
      "date",
      "hours",
      "balance",
      "signature",
    ]);
    expect(layout.customized).toBe(true);
  });

  it("reports unknown ids and non-column ordering instead of throwing", () => {
    const layout = resolveReportLayout(template, {
      hidden: ["nope"],
      columnOrder: ["signature", "ghost"],
    });
    expect(layout.ignored).toEqual(
      expect.arrayContaining([
        { field: "nope", reason: "unknown-field" },
        { field: "signature", reason: "not-a-column" },
        { field: "ghost", reason: "unknown-field" },
      ]),
    );
    expect(layout.visible).toContain("hours");
  });

  it("falls back to template defaults for unsupported paper, orientation and density", () => {
    const layout = resolveReportLayout(template, {
      orientation: "landscape",
      paper: "legal" as never,
      density: "huge" as never,
    });
    expect(layout).toMatchObject({
      paper: "letter",
      orientation: "portrait",
      density: "standard",
    });
    expect(layout.ignored.map((i) => i.reason).sort()).toEqual([
      "unsupported-density",
      "unsupported-orientation",
      "unsupported-paper",
    ]);
  });

  it("accepts supported A4 and compact density", () => {
    const layout = resolveReportLayout(template, {
      paper: "a4",
      density: "compact",
    });
    expect(layout).toMatchObject({
      paper: "a4",
      density: "compact",
      customized: true,
    });
  });
});

describe("pageRuleCss", () => {
  it("builds Letter and A4 rules with orientation and margin", () => {
    expect(pageRuleCss({ paper: "letter", orientation: "portrait" })).toBe(
      "@page { size: letter portrait; margin: 12mm; }",
    );
    expect(
      pageRuleCss({
        paper: "a4",
        orientation: "landscape",
        marginMm: 10,
        name: "report",
      }),
    ).toBe("@page report { size: A4 landscape; margin: 10mm; }");
  });

  it("rejects an unsafe margin or page name (no CSS injection through the name)", () => {
    expect(() =>
      pageRuleCss({ paper: "a4", orientation: "portrait", marginMm: -1 }),
    ).toThrow(RangeError);
    expect(() =>
      pageRuleCss({
        paper: "a4",
        orientation: "portrait",
        marginMm: Number.NaN,
      }),
    ).toThrow(RangeError);
    expect(() =>
      pageRuleCss({
        paper: "a4",
        orientation: "portrait",
        name: "x } body { display:none",
      }),
    ).toThrow(RangeError);
  });
});
