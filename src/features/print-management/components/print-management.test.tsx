import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { resolveReportLayout } from "@/components/print/report-layout";
import { ReportDocument } from "@/features/reporting/components/report-document";

import { sampleReport } from "../domain/sample-report";
import { REPORTING_CENTER_TEMPLATE } from "../domain/templates";
import { templateById } from "../domain/templates";
import { PrintLayoutProvider, ReportPageSetup } from "./print-layout-provider";
import { PrintManagementPage } from "./print-management-page";

beforeEach(() => window.localStorage.clear());

function renderPage(profileId: string | null = "alice") {
  return render(
    <PrintLayoutProvider profileId={profileId}>
      <PrintManagementPage onBack={() => {}} />
    </PrintLayoutProvider>,
  );
}

describe("Print Management page", () => {
  it("locks required fields and shows why", () => {
    renderPage();
    for (const name of [
      /Cover page/,
      /Summary totals/,
      /Employee statements/,
    ]) {
      const box = screen.getByRole("checkbox", { name });
      expect(box).toBeDisabled();
      expect(box).toBeChecked();
    }
    expect(
      screen.getByRole("checkbox", { name: /Employee register/ }),
    ).toBeEnabled();
  });

  it("saves a per-browser default, applies it to the report renderer, and resets", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("radio", { name: "A4" }));
    await userEvent.click(screen.getByRole("radio", { name: "Landscape" }));
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Payments and adjustments ledger/ }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Save as my default" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved as your default for this browser.",
    );
    const stored = JSON.parse(
      window.localStorage.getItem("tl.print.v1.alice.reporting-center")!,
    );
    expect(stored).toMatchObject({ paper: "a4", orientation: "landscape" });
    expect(stored.hidden).toContain("ledger");

    // A report rendered for the same profile picks the saved layout up.
    const { container } = render(
      <PrintLayoutProvider profileId="alice">
        <ReportDocument report={sampleReport()} view="combined" />
      </PrintLayoutProvider>,
    );
    const style = container.querySelector("style[data-print-page-setup]")!;
    expect(style.textContent).toContain("size: A4 landscape");
    expect(screen.queryByText("Adjustments & Payments Ledger")).toBeNull();

    await userEvent.click(
      screen.getByRole("button", { name: "Reset to default" }),
    );
    expect(
      window.localStorage.getItem("tl.print.v1.alice.reporting-center"),
    ).toBeNull();
  });

  it("does not offer to save without a signed-in profile, and never reads another profile's layout", () => {
    window.localStorage.setItem(
      "tl.print.v1.alice.reporting-center",
      JSON.stringify({ paper: "a4" }),
    );
    const { container } = render(
      <PrintLayoutProvider profileId="bob">
        <ReportDocument report={sampleReport()} view="combined" />
      </PrintLayoutProvider>,
    );
    expect(
      container.querySelector("style[data-print-page-setup]")!.textContent,
    ).toContain("size: letter portrait");
    renderPage(null);
    expect(
      screen.getAllByRole("button", { name: "Save as my default" })[0],
    ).toBeDisabled();
  });
});

describe("ReportDocument with a layout", () => {
  const report = sampleReport();

  it("omits hidden optional sections, discloses it on the cover, and keeps required ones", () => {
    const layout = resolveReportLayout(REPORTING_CENTER_TEMPLATE, {
      hidden: ["register", "ledger", "attendance", "cover", "summary"],
    });
    render(<ReportDocument report={report} view="combined" layout={layout} />);
    expect(screen.getByLabelText("Report cover")).toBeInTheDocument();
    expect(screen.getByTestId("report-customized-note")).toHaveTextContent(
      "employee register, attendance details, payments and adjustments ledger",
    );
    expect(screen.queryByText("Attendance Details")).toBeNull();
    expect(
      screen.getAllByRole("region", { name: /Employee Statement|statement/i })
        .length,
    ).toBeGreaterThan(0);
  });

  it("hides optional attendance columns, keeps the disclosure column, and the total row stays aligned", () => {
    const layout = resolveReportLayout(REPORTING_CENTER_TEMPLATE, {
      hidden: ["attendance.branch", "attendance.source", "attendance.notes"],
      columnOrder: ["attendance.hours", "attendance.date"],
    });
    render(
      <ReportDocument report={report} view="attendance" layout={layout} />,
    );
    const section = screen.getByRole("region", { name: "Attendance Details" });
    const headers = within(section)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(headers).toEqual(["Hours", "Date", "In", "Out", "Notes"]);
    const totalRow = section.querySelector("tr.report-total-row")!;
    const cells = [...totalRow.querySelectorAll("td")];
    const span = cells.reduce((n, c) => n + (c.colSpan || 1), 0);
    expect(span).toBe(headers.length);
  });

  it("falls back to the whole view rather than printing an empty Payment Ledger", () => {
    const layout = resolveReportLayout(REPORTING_CENTER_TEMPLATE, {
      hidden: ["ledger"],
    });
    render(<ReportDocument report={report} view="ledger" layout={layout} />);
    expect(
      screen.getByText("Adjustments & Payments Ledger"),
    ).toBeInTheDocument();
  });
});

describe("optional columns on fixed-layout statements", () => {
  it("hides optional columns by data-pcol but can never hide a required one", () => {
    const template = templateById("attendance-report")!;
    const layout = resolveReportLayout(template, {
      hidden: ["attendance-report.day", "attendance-report.hours"],
    });
    const { container } = render(<ReportPageSetup layout={layout} />);
    const css = container.querySelector("style")!.textContent!;
    expect(css).toContain('[data-pcol="attendance-report.day"]{display:none');
    expect(css).not.toContain("attendance-report.hours");
    expect(layout.ignored.map((i) => i.field)).toContain(
      "attendance-report.hours",
    );
  });

  it("the page lists the optional kiosk columns as toggles and locks the rest", async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole("radio", { name: /Kiosk timesheet/ }),
    );
    expect(screen.getByRole("checkbox", { name: /^Status/ })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: /^Break/ })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: /^Worked/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Move Status/ })).toBeNull();
  });
});
