import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ getClaims: vi.fn() }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth }),
}));

import { NextRequest } from "next/server";

import { PROXY_REFRESH_TIMEOUT_MS, refreshSupabaseSession } from "./proxy";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pk");
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
  auth.getClaims.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("proxy session refresh (V2.0.15 C4)", () => {
  it("a slow auth service cannot hold a request longer than the bound, and the request continues", async () => {
    auth.getClaims.mockReturnValue(new Promise(() => {}));
    const pending = refreshSupabaseSession(new NextRequest("http://x/"));
    await vi.advanceTimersByTimeAsync(PROXY_REFRESH_TIMEOUT_MS);
    const response = await pending;
    expect(response.status).toBe(200);
  });

  it("a thrown refresh error no longer turns into a 500", async () => {
    auth.getClaims.mockRejectedValue(new Error("auth down"));
    const response = await refreshSupabaseSession(new NextRequest("http://x/"));
    expect(response.status).toBe(200);
  });

  it("a prompt refresh is unchanged", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    const response = await refreshSupabaseSession(new NextRequest("http://x/"));
    expect(response.status).toBe(200);
    expect(auth.getClaims).toHaveBeenCalledTimes(1);
  });
});
