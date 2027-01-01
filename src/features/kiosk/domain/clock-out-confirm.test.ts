import { describe, expect, it } from "vitest";
import {
  CLOCK_OUT_CONFIRM_INITIAL as INIT,
  clockOutConfirmReducer as reduce,
  newClockOutIdempotencyKey,
} from "./clock-out-confirm";

describe("clock-out confirm state machine", () => {
  it("opens the confirm step with one key", () => {
    const s = reduce(INIT, { type: "request", idempotencyKey: "k1" });
    expect(s).toEqual({
      phase: "confirming",
      idempotencyKey: "k1",
      error: null,
    });
  });

  it("does not replace the key when requested again", () => {
    const s = reduce(INIT, { type: "request", idempotencyKey: "k1" });
    expect(
      reduce(s, { type: "request", idempotencyKey: "k2" }).idempotencyKey,
    ).toBe("k1");
  });

  it("ignores a second submit while submitting (duplicate protection)", () => {
    const s1 = reduce(reduce(INIT, { type: "request", idempotencyKey: "k1" }), {
      type: "submit",
    });
    expect(s1.phase).toBe("submitting");
    expect(reduce(s1, { type: "submit" })).toBe(s1);
  });

  it("cannot cancel an in-flight submit", () => {
    const s = reduce(reduce(INIT, { type: "request", idempotencyKey: "k1" }), {
      type: "submit",
    });
    expect(reduce(s, { type: "cancel" })).toBe(s);
  });

  it("keeps the SAME key across a failed attempt and retry", () => {
    let s = reduce(INIT, { type: "request", idempotencyKey: "k1" });
    s = reduce(s, { type: "submit" });
    s = reduce(s, { type: "failed", error: "nope" });
    expect(s).toEqual({ phase: "failed", idempotencyKey: "k1", error: "nope" });
    s = reduce(s, { type: "submit" });
    expect(s).toEqual({
      phase: "submitting",
      idempotencyKey: "k1",
      error: null,
    });
  });

  it("cancel returns to idle and the next attempt mints a new key", () => {
    let s = reduce(INIT, { type: "request", idempotencyKey: "k1" });
    s = reduce(s, { type: "cancel" });
    expect(s).toBe(INIT);
    expect(
      reduce(s, { type: "request", idempotencyKey: "k2" }).idempotencyKey,
    ).toBe("k2");
  });

  it("success resets; submit from idle is a no-op", () => {
    expect(reduce(INIT, { type: "submit" })).toBe(INIT);
    const s = reduce(reduce(INIT, { type: "request", idempotencyKey: "k1" }), {
      type: "submit",
    });
    expect(reduce(s, { type: "succeeded" })).toBe(INIT);
  });

  it("generates distinct prefixed keys", () => {
    const a = newClockOutIdempotencyKey();
    const b = newClockOutIdempotencyKey();
    expect(a).toMatch(/^kiosk-out-\d+-/);
    expect(a).not.toBe(b);
  });
});
