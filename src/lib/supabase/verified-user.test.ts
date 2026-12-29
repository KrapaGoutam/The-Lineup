import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// React's per-request `cache` is a pass-through outside a server request; model one request.
let requestScope: Map<unknown, unknown>;
vi.mock("react", () => ({
  cache: (fn: () => unknown) => () => {
    if (!requestScope.has(fn)) requestScope.set(fn, fn());
    return requestScope.get(fn);
  },
}));

import { getVerifiedUser } from "./verified-user";

type Answer = { data: { user: { id: string } | null }; error: unknown };
function client(token: string | null, answers: Answer[]) {
  const getUser = vi.fn(async () => answers.shift() ?? answers[0]);
  return {
    getUser,
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: token ? { access_token: token } : null },
      })),
      getUser,
    },
  };
}
const ok = (id: string): Answer => ({ data: { user: { id } }, error: null });
const bad: Answer = { data: { user: null }, error: new Error("revoked") };

describe("getVerifiedUser (V2.0.15 F-06)", () => {
  beforeEach(() => {
    requestScope = new Map();
  });

  it("asks the Auth server once per request for the same token, even concurrently", async () => {
    const c = client("tok-a", [ok("u1")]);
    const [a, b] = await Promise.all([
      getVerifiedUser(c as never),
      getVerifiedUser(c as never),
    ]);
    const third = await getVerifiedUser(c as never);
    expect(c.getUser).toHaveBeenCalledTimes(1);
    expect([a, b, third].map((r) => r.data.user?.id)).toEqual([
      "u1",
      "u1",
      "u1",
    ]);
  });

  it("never reuses an answer for a different token (sign-in / sign-out / refresh)", async () => {
    const first = client("tok-a", [ok("u1")]);
    const second = client("tok-b", [ok("u2")]);
    expect((await getVerifiedUser(first as never)).data.user?.id).toBe("u1");
    expect((await getVerifiedUser(second as never)).data.user?.id).toBe("u2");
    expect(second.getUser).toHaveBeenCalledTimes(1);
  });

  it("does not keep a failed or empty answer", async () => {
    const c = client("tok-a", [bad, ok("u1")]);
    expect((await getVerifiedUser(c as never)).data.user).toBeNull();
    expect((await getVerifiedUser(c as never)).data.user?.id).toBe("u1");
    expect(c.getUser).toHaveBeenCalledTimes(2);
  });

  it("does not memoise without a cookie token", async () => {
    const c = client(null, [ok("u1")]);
    await getVerifiedUser(c as never);
    await getVerifiedUser(c as never);
    expect(c.getUser).toHaveBeenCalledTimes(2);
  });

  it("a new request starts empty", async () => {
    const c = client("tok-a", [ok("u1")]);
    await getVerifiedUser(c as never);
    requestScope = new Map();
    await getVerifiedUser(c as never);
    expect(c.getUser).toHaveBeenCalledTimes(2);
  });

  it("falls back to a direct getUser when the session cannot be read", async () => {
    const c = client("tok-a", [ok("u1")]);
    c.auth.getSession.mockRejectedValueOnce(new Error("cookie store"));
    expect((await getVerifiedUser(c as never)).data.user?.id).toBe("u1");
  });

  it("a malformed Auth answer never becomes an unhandled rejection and is not memoised", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const getUser = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue(ok("u9"));
    const c = {
      auth: {
        getSession: async () => ({
          data: { session: { access_token: "tok-m" } },
        }),
        getUser,
      },
    };
    await getVerifiedUser(c as never);
    await new Promise((r) => setTimeout(r, 10));
    const next = await getVerifiedUser(c as never);
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(getUser).toHaveBeenCalledTimes(2);
    expect(next.data.user?.id).toBe("u9");
  });
});
