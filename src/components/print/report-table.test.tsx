import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ReportNumberCell, ReportTable, ReportTotalRow } from "./report-table";

describe("ReportTable", () => {
  it("renders a captioned table with total and number cells", () => {
    render(
      <ReportTable caption="Statement">
        <thead>
          <tr>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          <ReportTotalRow data-testid="total">
            <ReportNumberCell>$10.00</ReportNumberCell>
          </ReportTotalRow>
        </tbody>
      </ReportTable>,
    );
    expect(screen.getByRole("table", { name: "Statement" })).toHaveClass(
      "report-table",
    );
    expect(screen.getByTestId("total")).toHaveClass("report-total-row");
    expect(screen.getByText("$10.00")).toHaveClass("report-number");
  });
});
