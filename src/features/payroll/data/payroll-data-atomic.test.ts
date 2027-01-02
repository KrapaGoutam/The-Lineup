import { afterEach, describe, expect, it, vi } from "vitest";

import {
  atomicPayrollRpcEnabled,
  confirmPayment,
  lockPayrollPeriod,
  recordAdjustment,
  recordPayment,
  unlockPayrollPeriod,
  type PayrollPayment,
} from "./payroll-data";

afterEach(() => vi.unstubAllEnvs());

const PAYMENT_ROW = {
  id: 7,
  organization_id: "org",
  payroll_period_id: 1,
  amount_cents: 1234,
  payment_date: "2027-01-05",
  comment: null,
  status: "draft",
  created_at: "2027-01-05T00:00:00Z",
  created_by: "u",
  updated_at: "2027-01-05T00:00:00Z",
  confirmed_at: null,
  confirmed_by: null,
  reverses_payment_id: null,
};

function client(rpcResult: unknown) {
  const rpc = vi.fn().mockResolvedValue(rpcResult);
  // Any legacy table access would call `from`; the atomic path must never.
  const from = vi.fn(() => {
    throw new Error("legacy path used");
  });
  return { supabase: { rpc, from } as never, rpc, from };
}

describe("FINANCE-01 flag", () => {
  it("is OFF unless PAYROLL_ATOMIC_RPC is exactly 'true'", () => {
    expect(atomicPayrollRpcEnabled()).toBe(false);
    vi.stubEnv("PAYROLL_ATOMIC_RPC", "1");
    expect(atomicPayrollRpcEnabled()).toBe(false);
    vi.stubEnv("PAYROLL_ATOMIC_RPC", "true");
    expect(atomicPayrollRpcEnabled()).toBe(true);
  });
});

describe("atomic payroll path (flag on)", () => {
  it("lock and unlock call their RPCs once and never touch the tables", async () => {
    vi.stubEnv("PAYROLL_ATOMIC_RPC", "true");
    const { supabase, rpc, from } = client({ data: null, error: null });
    const base = { periodId: 5, organizationId: "o", actorProfileId: "a" };
    expect(await lockPayrollPeriod(supabase, base)).toEqual({
      ok: true,
      data: null,
    });
    await unlockPayrollPeriod(supabase, {
      ...base,
      reason: "wrong hours",
      previousLockedAt: null,
      previousLockedBy: null,
    });
    expect(rpc).toHaveBeenNthCalledWith(1, "payroll_period_lock", {
      p_period_id: 5,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "payroll_period_unlock", {
      p_period_id: 5,
      p_reason: "wrong hours",
    });
    expect(from).not.toHaveBeenCalled();
  });

  it("recordPayment passes the idempotency key and maps the returned row", async () => {
    vi.stubEnv("PAYROLL_ATOMIC_RPC", "true");
    const { supabase, rpc } = client({ data: PAYMENT_ROW, error: null });
    const result = await recordPayment(supabase, {
      organizationId: "org",
      periodId: 1,
      amountCents: 1234,
      paymentDate: "2027-01-05",
      comment: null,
      actorProfileId: "u",
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    });
    expect(rpc).toHaveBeenCalledWith("payroll_payment_record", {
      p_period_id: 1,
      p_amount_cents: 1234,
      p_payment_date: "2027-01-05",
      p_comment: undefined,
      p_idempotency_key: "11111111-1111-4111-8111-111111111111",
    });
    expect(result.ok && result.data.amountCents).toBe(1234);
  });

  it("surfaces our own messages and hides everything else", async () => {
    vi.stubEnv("PAYROLL_ATOMIC_RPC", "true");
    const payment = { id: 7 } as PayrollPayment;
    const user = client({
      data: null,
      error: {
        message: "This payment is already confirmed.",
        hint: "payroll_user",
      },
    });
    expect(
      await confirmPayment(user.supabase, { payment, actorProfileId: "u" }),
    ).toEqual({ ok: false, error: "This payment is already confirmed." });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const raw = client({
      data: null,
      error: { message: 'relation "secret" does not exist', hint: null },
    });
    expect(
      await recordAdjustment(raw.supabase, {
        organizationId: "o",
        periodId: 1,
        deltaCents: -5,
        reason: "because",
        actorProfileId: "u",
      }),
    ).toEqual({ ok: false, error: "Unable to reach payroll data right now." });
    spy.mockRestore();
  });
});

describe("legacy path (flag off) is untouched", () => {
  it("never calls the new RPCs", async () => {
    const rpc = vi.fn();
    const chain: Record<string, unknown> = {};
    const res = { error: null, data: null };
    for (const m of ["update", "eq", "select", "single", "insert", "delete"]) {
      chain[m] = vi.fn(() => chain);
    }
    (chain as { then: unknown }).then = (f: (v: unknown) => unknown) =>
      Promise.resolve(res).then(f);
    const supabase = { rpc, from: vi.fn(() => chain) } as never;
    await lockPayrollPeriod(supabase, {
      periodId: 1,
      organizationId: "o",
      actorProfileId: "a",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});
