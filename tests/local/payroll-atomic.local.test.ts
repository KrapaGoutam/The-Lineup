import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  confirmPayment,
  deleteDraftPayment,
  editDraftPayment,
  listAdjustmentsForPeriod,
  listPaymentsForPeriod,
  lockPayrollPeriod,
  recordAdjustment,
  recordPayment,
  summarizePeriodLedger,
  unlockPayrollPeriod,
  type PayrollPayment,
} from "@/features/payroll/data/payroll-data";

import {
  createPayrollFixture,
  must,
  type PayrollFixture,
} from "./support/payroll-fixture";

// FINANCE-01 against the DISPOSABLE local stack with real JWTs: the legacy path and the atomic
// path must leave byte-equivalent financial state and audit trails; overlapping and duplicate
// operations must resolve to exactly one effect; authorization must not widen.
describe("FINANCE-01 atomic payroll (real JWTs)", () => {
  let fx: PayrollFixture;
  const periods: Record<"legacy" | "atomic" | "other", number> = {
    legacy: 0,
    atomic: 0,
    other: 0,
  };

  beforeAll(async () => {
    fx = await createPayrollFixture();
    const base = {
      organization_id: fx.orgA.id,
      hours_snapshot: 100,
      rate_cents_snapshot: 1500,
      gross_cents: 150000,
      generated_by: fx.orgAGM.id,
    };
    const rows = must(
      await fx.admin
        .from("payroll_periods")
        .insert([
          {
            ...base,
            location_id: fx.locA,
            neon_user_id: 880001,
            period_month: "2027-01-01",
          },
          {
            ...base,
            location_id: fx.locA,
            neon_user_id: 880002,
            period_month: "2027-01-01",
          },
          {
            ...base,
            location_id: fx.locB,
            neon_user_id: 880003,
            period_month: "2027-01-01",
          },
        ])
        .select("id, neon_user_id"),
    );
    periods.legacy = rows.find((r) => r.neon_user_id === 880001)!.id;
    periods.atomic = rows.find((r) => r.neon_user_id === 880002)!.id;
    periods.other = rows.find((r) => r.neon_user_id === 880003)!.id;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await fx?.teardown();
  });

  /** Runs one full lifecycle with the app's own data functions and returns a normalized trace. */
  async function lifecycle(periodId: number, atomic: boolean) {
    vi.stubEnv("PAYROLL_ATOMIC_RPC", atomic ? "true" : "false");
    const sb = fx.mgrA.client as never;
    const actor = fx.mgrA.id;
    const ctx = {
      organizationId: fx.orgA.id,
      locationId: fx.locA,
      actorProfileId: actor,
    };
    const trace: unknown[] = [];

    const p1 = await recordPayment(sb, {
      ...ctx,
      periodId,
      amountCents: 40000,
      paymentDate: "2027-01-05",
      comment: "first",
    });
    const p2 = await recordPayment(sb, {
      ...ctx,
      periodId,
      amountCents: 12345,
      paymentDate: "2027-01-06",
      comment: null,
    });
    expect(p1.ok && p2.ok).toBe(true);
    const pay1 = (p1 as { data: PayrollPayment }).data;
    const pay2 = (p2 as { data: PayrollPayment }).data;
    const edited = await editDraftPayment(sb, {
      ...ctx,
      payment: pay2,
      amountCents: 20000,
      paymentDate: "2027-01-07",
      comment: "edited",
    });
    trace.push(edited.ok);
    const del = await deleteDraftPayment(sb, {
      ...ctx,
      payment: (edited as { data: PayrollPayment }).data,
    });
    trace.push(del.ok);
    const conf = await confirmPayment(sb, { ...ctx, payment: pay1 });
    trace.push(conf.ok);
    trace.push(
      (await confirmPayment(sb, { ...ctx, payment: pay1 })).ok, // double confirm must fail on both paths
    );
    trace.push(
      (
        await recordAdjustment(sb, {
          ...ctx,
          periodId,
          deltaCents: -36000,
          reason: "Clawback of a wrong payment",
        })
      ).ok,
    );
    trace.push(
      (
        await recordAdjustment(sb, {
          ...ctx,
          periodId,
          deltaCents: 500,
          reason: "Rounding correction",
        })
      ).ok,
    );
    trace.push((await lockPayrollPeriod(sb, { ...ctx, periodId })).ok);
    trace.push((await lockPayrollPeriod(sb, { ...ctx, periodId })).ok); // already locked
    trace.push(
      (
        await unlockPayrollPeriod(sb, {
          ...ctx,
          periodId,
          reason: "Hours were wrong",
          previousLockedAt: null,
          previousLockedBy: null,
        })
      ).ok,
    );

    const payments = must(
      (await listPaymentsForPeriod(sb, { periodId })) as never,
    ) as PayrollPayment[];
    const adjustments = must(
      (await listAdjustmentsForPeriod(sb, { periodId })) as never,
    ) as { deltaCents: number; reason: string }[];
    const ledger = summarizePeriodLedger({
      grossCents: 150000,
      payments,
      adjustments,
    });
    const period = must(
      await fx.admin
        .from("payroll_periods")
        .select("status, locked_at, locked_by, gross_cents")
        .eq("id", periodId)
        .single(),
    );
    const audit = must(
      await fx.admin
        .from("audit_events")
        .select(
          "action, entity_type, location_id, actor_profile_id, before_state, after_state, reason",
        )
        .in("entity_type", [
          "payroll_period",
          "payroll_payment",
          "payroll_adjustment",
        ])
        .eq("organization_id", fx.orgA.id)
        .order("id"),
    ) as {
      action: string;
      entity_type: string;
      location_id: string | null;
      actor_profile_id: string | null;
      before_state: unknown;
      after_state: unknown;
      reason: string | null;
    }[];
    return { trace, ledger, period, payments, adjustments, audit };
  }

  it("the legacy and the atomic paths produce the same money, status and audit trail", async () => {
    const before = must(
      await fx.admin
        .from("audit_events")
        .select("id", { count: "exact" })
        .eq("organization_id", fx.orgA.id),
    ).length;
    const legacy = await lifecycle(periods.legacy, false);
    const mid = must(
      await fx.admin
        .from("audit_events")
        .select("id")
        .eq("organization_id", fx.orgA.id),
    ).length;
    const atomic = await lifecycle(periods.atomic, true);
    const after = must(
      await fx.admin
        .from("audit_events")
        .select("id")
        .eq("organization_id", fx.orgA.id),
    ).length;

    // Indices 3 (repeat confirm) and 7 (repeat lock) are rejected by the ACTION layer on the legacy
    // path (its data layer is lenient, which is the race FINANCE-01 closes); the RPCs enforce them
    // in the database, so they must be false here and everything else identical.
    expect(legacy.trace[3]).toBe(true);
    expect(legacy.trace[7]).toBe(true);
    expect(atomic.trace[3]).toBe(false);
    expect(atomic.trace[7]).toBe(false);
    expect(atomic.trace.filter((_, i) => i !== 3 && i !== 7)).toEqual(
      legacy.trace.filter((_, i) => i !== 3 && i !== 7),
    );
    expect(atomic.ledger).toEqual(legacy.ledger);
    expect(atomic.ledger.balanceCents).toBe(150000 - 40000 - (-36000 + 500)); // formula unchanged
    expect(atomic.period.status).toBe(legacy.period.status);
    expect(atomic.period.locked_at).toBe(legacy.period.locked_at);
    expect(atomic.payments.map((p) => [p.status, p.amountCents])).toEqual(
      legacy.payments.map((p) => [p.status, p.amountCents]),
    );
    expect(atomic.adjustments.map((a) => [a.deltaCents, a.reason])).toEqual(
      legacy.adjustments.map((a) => [a.deltaCents, a.reason]),
    );
    // The legacy path audits the repeat confirm and the repeat lock a second time (the race the
    // RPCs close); the atomic path writes exactly one audit row per effective change.
    const legacyN = mid - before;
    const atomicN = after - mid;
    expect(legacyN - atomicN).toBe(2);
    const strip = (rows: typeof legacy.audit) =>
      rows.map((r) => [
        r.action,
        r.entity_type,
        r.location_id,
        r.actor_profile_id,
        r.reason,
      ]);
    const all = atomic.audit; // both runs share the org; the second half is the atomic run
    const dedupe = (rows: unknown[][]) =>
      rows.filter(
        (r, i) =>
          i === 0 ||
          !["payroll_payment_confirmed", "payroll_period_locked"].includes(
            String(r[0]),
          ) ||
          r[0] !== rows[i - 1][0],
      );
    expect(strip(all.slice(-atomicN))).toEqual(
      dedupe(strip(all.slice(-atomicN - legacyN, -atomicN))),
    );
  });

  it("two overlapping confirmations produce exactly one confirmation and one audit event", async () => {
    const pay = must(
      await fx.mgrA.client.rpc("payroll_payment_record", {
        p_period_id: periods.atomic,
        p_amount_cents: 777,
        p_payment_date: "2027-01-09",
      }),
    );
    const [a, b] = await Promise.all([
      fx.mgrA.client.rpc("payroll_payment_confirm", { p_payment_id: pay.id }),
      fx.orgAGM.client.rpc("payroll_payment_confirm", { p_payment_id: pay.id }),
    ]);
    const oks = [a, b].filter((r) => !r.error);
    expect(oks).toHaveLength(1);
    expect([a, b].find((r) => r.error)!.error!.message).toBe(
      "This payment is already confirmed.",
    );
    const audit = must(
      await fx.admin
        .from("audit_events")
        .select("id")
        .eq("action", "payroll_payment_confirmed")
        .eq("entity_id", String(pay.id)),
    );
    expect(audit).toHaveLength(1);
  });

  it("a duplicate submit with the same key (even in parallel) records once", async () => {
    const key = randomUUID();
    const calls = await Promise.all(
      Array.from({ length: 5 }, () =>
        fx.mgrA.client.rpc("payroll_payment_record", {
          p_period_id: periods.atomic,
          p_amount_cents: 999,
          p_payment_date: "2027-01-10",
          p_idempotency_key: key,
        }),
      ),
    );
    expect(calls.every((c) => !c.error)).toBe(true);
    const ids = new Set(calls.map((c) => c.data!.id));
    expect(ids.size).toBe(1);
    const rows = must(
      await fx.admin
        .from("payroll_payments")
        .select("id")
        .eq("payroll_period_id", periods.atomic)
        .eq("amount_cents", 999),
    );
    expect(rows).toHaveLength(1);
    const audit = must(
      await fx.admin
        .from("audit_events")
        .select("id")
        .eq("action", "payroll_payment_recorded")
        .eq("entity_id", String(ids.values().next().value)),
    );
    expect(audit).toHaveLength(1);
    // the same for adjustments
    const akey = randomUUID();
    const adj = await Promise.all(
      Array.from({ length: 4 }, () =>
        fx.mgrA.client.rpc("payroll_adjustment_record", {
          p_period_id: periods.atomic,
          p_delta_cents: 321,
          p_reason: "parallel duplicate",
          p_idempotency_key: akey,
        }),
      ),
    );
    expect(new Set(adj.map((c) => c.data!.id)).size).toBe(1);
    const adjRows = must(
      await fx.admin
        .from("payroll_adjustments")
        .select("id")
        .eq("payroll_period_id", periods.atomic)
        .eq("delta_cents", 321),
    );
    expect(adjRows).toHaveLength(1);
  });

  it("authorization does not widen: wrong location, other organization, staff and an overall-less attacker are refused", async () => {
    const refused = async (
      r: PromiseLike<{ error: { message: string } | null }>,
    ) => (await r).error?.message;
    expect(
      await refused(
        fx.mgrA.client.rpc("payroll_period_lock", {
          p_period_id: periods.other,
        }),
      ),
    ).toBe("That payroll period could not be found.");
    expect(
      await refused(
        fx.attackerB.client.rpc("payroll_period_lock", {
          p_period_id: periods.atomic,
        }),
      ),
    ).toBe("That payroll period could not be found.");
    expect(
      await refused(
        fx.staffA.client.rpc("payroll_payment_record", {
          p_period_id: periods.atomic,
          p_amount_cents: 1,
          p_payment_date: "2027-01-01",
        }),
      ),
    ).toBe("That payroll period could not be found.");
    expect(
      await refused(
        fx.asstA.client.rpc("payroll_adjustment_record", {
          p_period_id: periods.other,
          p_delta_cents: 1,
          p_reason: "nope nope",
        }),
      ),
    ).toBe("That payroll period could not be found.");
    // the org-wide manager and the Overall Manager still can
    expect(
      await refused(
        fx.orgAGM.client.rpc("payroll_period_lock", {
          p_period_id: periods.other,
        }),
      ),
    ).toBeUndefined();
    expect(
      await refused(
        fx.overall.client.rpc("payroll_period_unlock", {
          p_period_id: periods.other,
          p_reason: "overall check",
        }),
      ),
    ).toBeUndefined();
  });

  it("the existing atomic unconfirm is unchanged and still works on an RPC-confirmed payment", async () => {
    const pay = must(
      await fx.mgrA.client.rpc("payroll_payment_record", {
        p_period_id: periods.atomic,
        p_amount_cents: 555,
        p_payment_date: "2027-01-11",
      }),
    );
    must(
      await fx.mgrA.client.rpc("payroll_payment_confirm", {
        p_payment_id: pay.id,
      }),
    );
    const un = await fx.mgrA.client.rpc("unconfirm_payroll_payment", {
      p_payment_id: pay.id,
      p_reason: "entered wrong",
    });
    expect(un.error).toBeNull();
    const row = must(
      await fx.admin
        .from("payroll_payments")
        .select("status, confirmed_by")
        .eq("id", pay.id)
        .single(),
    );
    expect(row).toEqual({ status: "draft", confirmed_by: null });
  });
});
