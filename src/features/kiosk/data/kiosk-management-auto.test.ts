import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("./kiosk-management-session", () => ({
  managementCredentials: vi.fn(),
}));

import { mapAutoError } from "./kiosk-management-auto";

describe("mapAutoError", () => {
  it("maps a payroll freeze to its own code, whatever the SQLSTATE", () => {
    expect(
      mapAutoError({
        code: "55000",
        message: "PERIOD_FROZEN: a payroll period",
      }).code,
    ).toBe("period_frozen");
  });
  it("maps a stale version and a foreign record", () => {
    expect(mapAutoError({ code: "P0004", message: "x" }).code).toBe("stale");
    expect(mapAutoError({ code: "42501", message: "x" }).code).toBe(
      "forbidden",
    );
  });
  it("passes through authored validation messages", () => {
    const f = mapAutoError({
      code: "22023",
      message: "A reason of 3 to 500 characters is required",
    });
    expect(f).toEqual({
      code: "invalid",
      message: "A reason of 3 to 500 characters is required",
    });
  });
  it("never leaks an unknown database error", () => {
    const f = mapAutoError({
      code: "XX000",
      message: "relation public.secret does not exist",
    });
    expect(f.code).toBe("unavailable");
    expect(f.message).not.toMatch(/secret/);
  });
});
