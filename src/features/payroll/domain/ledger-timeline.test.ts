import { describe, expect, it } from "vitest";

import { buildLedgerTimeline } from "./ledger-timeline";

const base = {
  grossCents: 70000,
  generatedAt: "2026-09-01T00:00:00Z",
  payments: [
    {
      id: 1,
      amountCents: 20000,
      paymentDate: "2026-09-02",
      status: "confirmed" as const,
      comment: null,
    },
    {
      id: 2,
      amountCents: 15000,
      paymentDate: "2026-09-10",
      status: "draft" as const,
      comment: null,
    },
  ],
  adjustments: [
    {
      id: 1,
      createdAt: "2026-09-05T00:00:00Z",
      deltaCents: 5000,
      reason: "Credit",
    },
    {
      id: 2,
      createdAt: "2026-09-06T00:00:00Z",
      deltaCents: -2000,
      reason: "Clawback",
    },
  ],
  balanceCents: 70000 - 20000 - 3000,
};

describe("ledger timeline", () => {
  it("applies balance = gross - confirmed payments - adjustments entry by entry", () => {
    const { rows, reconciles } = buildLedgerTimeline(base);
    expect(rows.map((r) => r.runningCents)).toEqual([
      70000, 50000, 45000, 47000, 47000,
    ]);
    expect(reconciles).toBe(true);
  });

  it("a positive stored adjustment lowers the balance; a negative one raises it", () => {
    const { rows } = buildLedgerTimeline(base);
    expect(rows.find((r) => r.key === "a1")!.effectCents).toBe(-5000);
    expect(rows.find((r) => r.key === "a2")!.effectCents).toBe(2000);
  });

  it("a draft payment is listed but never moves the balance", () => {
    const { rows } = buildLedgerTimeline(base);
    const draft = rows.find((r) => r.kind === "draft_payment")!;
    expect(draft.effectCents).toBe(0);
    expect(draft.amountCents).toBe(15000);
    expect(draft.label).toContain("not counted");
  });

  it("reports when the running balance disagrees with the headline balance", () => {
    expect(buildLedgerTimeline({ ...base, balanceCents: 1 }).reconciles).toBe(
      false,
    );
  });

  it("is deterministic for entries on the same day", () => {
    const a = buildLedgerTimeline(base).rows.map((r) => r.key);
    const b = buildLedgerTimeline({
      ...base,
      payments: [...base.payments].reverse(),
    }).rows.map((r) => r.key);
    expect(a).toEqual(b);
  });
});

describe("agreement with the statement ledger", () => {
  it("final running balance equals the statement builder's (confirmed-only) result", async () => {
    const { buildPayrollLedgerLines } = await import("./calculate-payroll");
    const lines = buildPayrollLedgerLines({
      grossCents: base.grossCents,
      periodMonth: "2026-09-01",
      confirmedPayments: base.payments
        .filter((p) => p.status === "confirmed")
        .map((p) => ({
          paymentDate: p.paymentDate,
          amountCents: p.amountCents,
          comment: p.comment,
        })),
      adjustments: base.adjustments,
    });
    const { rows } = buildLedgerTimeline(base);
    expect(rows[rows.length - 1].runningCents).toBe(
      lines[lines.length - 1].runningBalanceCents,
    );
  });
});
