import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DeadlineError, fetchWithTimeout, withDeadline } from "./deadline";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("withDeadline (V2.0.15)", () => {
  it("passes a value through and clears its timer", async () => {
    await expect(withDeadline(Promise.resolve(7), 1000)).resolves.toBe(7);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes the original rejection through", async () => {
    await expect(
      withDeadline(Promise.reject(new Error("boom")), 1000),
    ).rejects.toThrow("boom");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects with DeadlineError when the work never settles", async () => {
    const hung = new Promise<never>(() => {});
    const result = withDeadline(hung, 1000);
    const assertion = expect(result).rejects.toBeInstanceOf(DeadlineError);
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it("ignores a late result after the deadline fired", async () => {
    let finish: (v: string) => void = () => {};
    const slow = new Promise<string>((r) => (finish = r));
    const result = withDeadline(slow, 500);
    const assertion = expect(result).rejects.toBeInstanceOf(DeadlineError);
    await vi.advanceTimersByTimeAsync(500);
    await assertion;
    finish("late"); // must not throw or resurrect the promise
  });
});

describe("fetchWithTimeout (V2.0.15)", () => {
  it("aborts a request that never answers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      ),
    );
    const result = fetchWithTimeout("/api/x", {}, 2000);
    const assertion = expect(result).rejects.toMatchObject({
      name: "AbortError",
    });
    await vi.advanceTimersByTimeAsync(2000);
    await assertion;
  });

  it("returns a prompt response and leaves no timer behind", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("ok")),
    );
    const res = await fetchWithTimeout("/api/x", {}, 2000);
    expect(await res.text()).toBe("ok");
    expect(vi.getTimerCount()).toBe(0);
  });
});
