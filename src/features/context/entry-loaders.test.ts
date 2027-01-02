import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * V2-003.001 — the REAL initial loaders, given a verified scope, must use that
 * exact location/time zone and must never fall back to the legacy
 * primary-location query (`from("locations")` ordered by creation).
 * Only the Supabase client and the (organization-wide) roster/attendance
 * helpers are doubled.
 */

const log = vi.hoisted(() => ({
  tables: [] as string[],
  rpcs: [] as Array<{ name: string; args: unknown }>,
  eqs: [] as Array<{ table: string; column: string; value: unknown }>,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
    rpc: async (name: string, args: unknown) => {
      log.rpcs.push({ name, args });
      return { data: [], error: null };
    },
    from: (table: string) => {
      log.tables.push(table);
      const builder: Record<string, unknown> = {};
      for (const method of [
        "select",
        "in",
        "gte",
        "lte",
        "lt",
        "gt",
        "order",
        "limit",
        "is",
        "neq",
        "not",
        "or",
        "contains",
      ]) {
        builder[method] = () => builder;
      }
      builder.eq = (column: string, value: unknown) => {
        log.eqs.push({ table, column, value });
        return builder;
      };
      builder.maybeSingle = async () => ({ data: null, error: null });
      builder.single = async () => ({ data: null, error: null });
      builder.then = (resolve: (v: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve);
      return builder;
    },
  }),
}));

vi.mock("@/features/team/data/roster", () => ({
  getOrganizationRoster: async () => [],
}));

vi.mock("@/features/tips/data/fetch-clocked-in-roster", () => ({
  fetchClockedInRoster: async () => ({ ok: true, data: [] }),
}));

import { getAllocationContext } from "@/features/allocation/data/allocation-data";
import { getScheduleContext } from "@/features/schedules/data/schedule-data";
import { getTipsContext } from "@/features/tips/data/tips-data";

const SCOPE = {
  organizationId: "org-monks",
  locationId: "loc-webster",
  timeZone: "America/Chicago",
};

describe("initial loaders honour the verified scope (V2-003.001)", () => {
  beforeEach(() => {
    log.tables.length = 0;
    log.rpcs.length = 0;
    log.eqs.length = 0;
  });

  it("CTX-19: schedule uses the verified location + time zone and never queries a primary location", async () => {
    const ctx = await getScheduleContext("org-monks", SCOPE);
    expect(ctx?.locationId).toBe("loc-webster");
    expect(ctx?.timeZone).toBe("America/Chicago");
    expect(log.tables).not.toContain("locations");
    expect(
      log.eqs.filter((e) => e.column === "location_id").map((e) => e.value),
    ).toEqual(["loc-webster", "loc-webster", "loc-webster"]);
  });

  it("CTX-19: tips uses the verified location + time zone and never queries a primary location", async () => {
    const ctx = await getTipsContext("org-monks", SCOPE);
    expect(ctx?.locationId).toBe("loc-webster");
    expect(ctx?.timeZone).toBe("America/Chicago");
    expect(log.tables).not.toContain("locations");
    // V2-005.003 / V2.0.8: Tips reads only location-authorized RPCs (roster, today's
    // range, and the legacy day lock state), each bound to the verified location; there
    // are no direct table reads at all.
    expect(log.tables).toEqual([]);
    expect(log.rpcs.map((r) => r.name).sort()).toEqual([
      "tips_get_day_data",
      "tips_get_range",
      "tips_location_roster",
    ]);
    for (const call of log.rpcs) {
      expect(call.args).toMatchObject({
        p_organization_id: "org-monks",
        p_location_id: "loc-webster",
      });
    }
  });

  it("CTX-19: allocation uses the verified location + time zone and never queries a primary location", async () => {
    const ctx = await getAllocationContext("org-monks", undefined, SCOPE);
    expect(log.rpcs).toEqual([
      {
        name: "board_location_roster",
        args: { p_organization_id: "org-monks", p_location_id: "loc-webster" },
      },
    ]);
    expect(ctx?.locationId).toBe("loc-webster");
    // V2.0.16 F1: the floor descriptor is read from the VERIFIED location's own row, keyed by its
    // id and nothing else. There is still no primary / first-location lookup.
    expect(log.eqs.filter((e) => e.table === "locations")).toEqual([
      { table: "locations", column: "id", value: "loc-webster" },
    ]);
    expect(
      log.eqs.filter((e) => e.column === "location_id").map((e) => e.value),
    ).toContain("loc-webster");
    expect(
      log.eqs.filter((e) => e.column === "location_id").map((e) => e.value),
    ).not.toContainEqual(expect.not.stringMatching(/^loc-webster$/));
  });

  it("CTX-18: every loader fails safe (null) when the scope belongs to another organization", async () => {
    const other = { ...SCOPE, organizationId: "org-liquor" };
    expect(await getScheduleContext("org-monks", other)).toBeNull();
    expect(await getTipsContext("org-monks", other)).toBeNull();
    expect(
      await getAllocationContext("org-monks", undefined, other),
    ).toBeNull();
    expect(log.tables).not.toContain("locations");
  });

  it("legacy direct callers (no scope) still use the primary-location helper, which now verifies via the canonical resolver and fails closed (V2-003.003)", async () => {
    // Signed-out double: the helper authenticates first and never reaches the
    // legacy "oldest location" query.
    await getTipsContext("org-monks");
    expect(log.tables).not.toContain("locations");
  });
});
