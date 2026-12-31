/**
 * Presentation only: the same facts the ledger already holds, in date order, with the running
 * balance after each one. It performs no new calculation of its own -- it applies the existing
 * formula one entry at a time:
 *
 *   balance = gross - confirmed payments - adjustments
 *
 * A positive stored adjustment lowers the balance owed, a negative one raises it. A draft payment
 * is listed but never moves the balance. `reconciles` is true only when the final running balance
 * equals the balance the ledger was given, so the UI can refuse to show a running column that
 * disagrees with the headline figure.
 */
export interface TimelineInput {
  readonly grossCents: number;
  readonly generatedAt: string;
  readonly payments: ReadonlyArray<{
    readonly id: number;
    readonly amountCents: number;
    readonly paymentDate: string;
    readonly status: "draft" | "confirmed";
    readonly comment: string | null;
  }>;
  readonly adjustments: ReadonlyArray<{
    readonly id: number;
    readonly createdAt: string;
    readonly deltaCents: number;
    readonly reason: string;
  }>;
  readonly balanceCents: number;
}

export interface TimelineRow {
  readonly key: string;
  readonly date: string; // YYYY-MM-DD
  readonly kind: "generated" | "payment" | "draft_payment" | "adjustment";
  readonly label: string;
  /** Effect on the balance owed (negative lowers it). 0 for a draft. */
  readonly effectCents: number;
  /** The face amount for display (a draft keeps its amount although it has no effect). */
  readonly amountCents: number;
  readonly runningCents: number;
}

const ORDER = { generated: 0, adjustment: 1, payment: 2, draft_payment: 3 };

export function buildLedgerTimeline(input: TimelineInput): {
  rows: TimelineRow[];
  reconciles: boolean;
} {
  const entries: Omit<TimelineRow, "runningCents">[] = [
    {
      key: "generated",
      date: input.generatedAt.slice(0, 10),
      kind: "generated",
      label: "Payroll generated",
      effectCents: input.grossCents,
      amountCents: input.grossCents,
    },
    ...input.payments.map((p) => ({
      key: `p${p.id}`,
      date: p.paymentDate,
      kind: (p.status === "confirmed"
        ? "payment"
        : "draft_payment") as TimelineRow["kind"],
      label:
        p.status === "confirmed"
          ? `Payment${p.comment ? ` · ${p.comment}` : ""}`
          : `Draft payment (not counted)${p.comment ? ` · ${p.comment}` : ""}`,
      effectCents: p.status === "confirmed" ? -p.amountCents : 0,
      amountCents: p.amountCents,
    })),
    ...input.adjustments.map((a) => ({
      key: `a${a.id}`,
      date: a.createdAt.slice(0, 10),
      kind: "adjustment" as const,
      label: `Adjustment · ${a.reason}`,
      effectCents: -a.deltaCents,
      amountCents: a.deltaCents,
    })),
  ];
  entries.sort(
    (x, y) =>
      x.date.localeCompare(y.date) ||
      ORDER[x.kind] - ORDER[y.kind] ||
      x.key.localeCompare(y.key),
  );
  let running = 0;
  const rows = entries.map((e) => {
    running += e.effectCents;
    return { ...e, runningCents: running };
  });
  return { rows, reconciles: running === input.balanceCents };
}
