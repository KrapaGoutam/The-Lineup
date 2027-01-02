import { describe, expect, it } from "vitest";

import { resolveReportLayout } from "@/components/print/report-layout";

import {
  clearPrintPrefs,
  loadPrintPrefs,
  parsePrintPrefs,
  printPrefsKey,
  savePrintPrefs,
} from "./preferences";
import { REPORTING_CENTER_TEMPLATE, templateById } from "./templates";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("print preference storage", () => {
  it("keys by profile and template, rejecting unsafe ids", () => {
    expect(printPrefsKey("p-1", "reporting-center")).toBe(
      "tl.print.v1.p-1.reporting-center",
    );
    expect(printPrefsKey("", "reporting-center")).toBeNull();
    expect(printPrefsKey("../evil", "reporting-center")).toBeNull();
    expect(printPrefsKey("p-1", "a.b")).toBeNull();
  });

  it("isolates two people who share a browser", () => {
    const store = memoryStorage();
    savePrintPrefs(store, "alice", "reporting-center", { paper: "a4" });
    expect(loadPrintPrefs(store, "alice", "reporting-center")).toEqual({
      paper: "a4",
    });
    expect(loadPrintPrefs(store, "bob", "reporting-center")).toBeNull();
    expect(loadPrintPrefs(store, null, "reporting-center")).toBeNull();
    clearPrintPrefs(store, "alice", "reporting-center");
    expect(loadPrintPrefs(store, "alice", "reporting-center")).toBeNull();
  });

  it("drops malformed or hostile stored values", () => {
    expect(parsePrintPrefs("not json")).toBeNull();
    expect(parsePrintPrefs("[1,2]")).toBeNull();
    expect(
      parsePrintPrefs(
        JSON.stringify({
          paper: "legal",
          orientation: "sideways",
          density: 9,
          hidden: ["ledger", 5, { x: 1 }],
        }),
      ),
    ).toEqual({ hidden: ["ledger"] });
  });

  it("a hand-edited preference still cannot hide a required field", () => {
    const store = memoryStorage();
    store.setItem(
      "tl.print.v1.alice.reporting-center",
      JSON.stringify({
        hidden: [
          "cover",
          "summary",
          "statements",
          "attendance.notes",
          "ledger",
        ],
        paper: "a4",
      }),
    );
    const request = loadPrintPrefs(store, "alice", "reporting-center")!;
    const layout = resolveReportLayout(REPORTING_CENTER_TEMPLATE, request);
    for (const id of ["cover", "summary", "statements", "attendance.notes"])
      expect(layout.visible).toContain(id);
    expect(layout.hidden).toEqual(["ledger"]);
    expect(layout.paper).toBe("a4");
    expect(layout.ignored.filter((i) => i.reason === "required")).toHaveLength(
      4,
    );
  });

  it("the Reporting Center template protects identity, totals, balances and disclosures", () => {
    const required = REPORTING_CENTER_TEMPLATE.fields
      .filter((f) => f.required)
      .map((f) => f.id);
    expect(required).toEqual(
      expect.arrayContaining([
        "cover",
        "summary",
        "statements",
        "attendance.date",
        "attendance.hours",
        "attendance.notes",
      ]),
    );
    expect(templateById("payroll-statement")?.fields).toEqual([]);
    expect(templateById("nope")).toBeUndefined();
  });
});
