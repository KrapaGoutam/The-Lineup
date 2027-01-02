import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Report table primitives for print and on-screen statements. They only add
 * semantic structure and class names; pagination behaviour (repeat header on
 * every page, never split a row, keep totals with the row above) comes from
 * the shared `.report-document` print rules in globals.css, which is why a
 * report root must carry that class (see ReportDocument). No calculations.
 */
export function ReportTable({
  caption,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"table">, "children"> & {
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <table className={cn("report-table", className)} {...props}>
      <caption className="report-table-caption">{caption}</caption>
      {children}
    </table>
  );
}

/** A totals row. Keeps with the row above when printed (see globals.css). */
export function ReportTotalRow({
  className,
  ...props
}: React.ComponentProps<"tr">) {
  return <tr className={cn("report-total-row", className)} {...props} />;
}

/** Numeric cell: right aligned, tabular numerals, never wraps. */
export function ReportNumberCell({
  className,
  ...props
}: React.ComponentProps<"td">) {
  return <td className={cn("report-number", className)} {...props} />;
}
