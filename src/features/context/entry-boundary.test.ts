import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Static guards that keep the entry boundary honest (V2-003.001).
 */
const root = process.cwd();
// Guards inspect CODE, not the explanatory comments that name what is forbidden.
const read = (path: string) =>
  readFileSync(join(root, path), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("entry-boundary static guards", () => {
  it("the entry data path (page-data) never uses the legacy primary-location helper", () => {
    const source = read("src/lib/page-data.ts");
    expect(source).not.toMatch(/getPrimaryLocation|primary-location/);
    // and always forwards the verified scope to all three loaders
    expect(source).toMatch(
      /getScheduleContext\(context\.organizationId, scope\)/,
    );
    expect(source).toMatch(/getTipsContext\(context\.organizationId, scope\)/);
    expect(source).toMatch(
      /getAllocationContext\(context\.organizationId, undefined, scope\)/,
    );
  });

  it("context resolution never uses a privileged/service-role client or the legacy primary location", () => {
    for (const file of [
      "src/features/context/data/active-context.ts",
      "src/features/context/data/context-cookie-reader.ts",
      "src/features/context/domain/active-context.ts",
      "src/features/context/domain/context-cookie.ts",
    ]) {
      const source = read(file);
      expect(source, file).not.toMatch(
        /service[_-]?role|SERVICE_ROLE|supabase\/admin|createAdminClient/i,
      );
      expect(source, file).not.toMatch(/getPrimaryLocation/);
    }
  });

  it("the cookie is never written by the resolver, the reader or the entry data path (writes live only in context-cookie-writer)", () => {
    for (const file of [
      "src/features/context/data/active-context.ts",
      "src/features/context/data/context-cookie-reader.ts",
      "src/lib/page-data.ts",
    ]) {
      const source = read(file);
      expect(source, file).not.toMatch(
        /cookies?\(\)\.set|\.set\(|\.delete\(|document\.cookie|localStorage|sessionStorage/,
      );
    }
  });

  it("identity comes only from supabase.auth.getUser(), through the per-request verified-user memo", () => {
    const source = read("src/features/context/data/active-context.ts");
    expect(source).toMatch(/getVerifiedUser\(supabase\)/);
    expect(source).not.toMatch(
      /getSession\(|getClaims\(|jwt-decode|atob\(|auth\.getUser\(\)/,
    );
    // V2.0.15 F-06: the memo still verifies with the Auth server (getUser) and only reads
    // the cookie's access token as a cache key; it never takes identity from the session.
    const memo = read("src/lib/supabase/verified-user.ts");
    expect(memo).toMatch(/auth\.getUser\(\)/);
    expect(memo).toMatch(/session\?\.access_token/);
    expect(memo).not.toMatch(/session\??\.user|getClaims\(|jwt-decode|atob\(/);
  });

  it("V2-003.003: the legacy follow-up helper never picks the oldest location and the redirect is built only from verified data", () => {
    const legacy = read("src/features/locations/data/primary-location.ts");
    expect(legacy).not.toMatch(/created_at|ascending|\.limit\(/);
    expect(legacy).toMatch(/listCurrentEligibleContexts/);
    const pageData = read("src/lib/page-data.ts");
    // the only redirect target is the canonical builder fed by a resolved context
    expect(pageData).toMatch(/contextSwitchHref\(resolution\.context, ""\)/);
    expect(pageData).toMatch(
      /routeSlug: options\.globalEntry \? null : restaurantSlug/,
    );
    expect(pageData).not.toMatch(/searchParams|headers\(|referer/i);
  });

  it("V2-003.004: the only module that writes the cookie is the centralized writer, which only stores the serialized id pair", () => {
    const writer = read("src/features/context/data/context-cookie-writer.ts");
    expect(writer).toMatch(/serializeActiveContextCookie\(/);
    expect(writer).toMatch(/activeContextWriteOptions\(/);
    expect(writer).toMatch(/activeContextClearOptions\(/);
    expect(writer).not.toMatch(/domain\s*:/);
    for (const file of [
      "src/features/context/data/context-persistence.ts",
      "src/features/context/actions/context-actions.ts",
      "src/features/context/data/context-cookie-writer.ts",
    ]) {
      const source = read(file);
      expect(source, file).not.toMatch(
        /service[_-]?role|SERVICE_ROLE|supabase\/admin|createAdminClient/i,
      );
      expect(source, file).not.toMatch(
        /document\.cookie|localStorage|sessionStorage/,
      );
    }
    // No other source file may touch the cookie name through a setter.
    const stack = [join(root, "src")];
    const offenders: string[] = [];
    while (stack.length) {
      const dir = stack.pop()!;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (
          /\.(ts|tsx)$/.test(entry.name) &&
          !/\.test\./.test(entry.name) &&
          !full.endsWith("context-cookie-writer.ts") &&
          /ACTIVE_CONTEXT_COOKIE_NAME/.test(readFileSync(full, "utf8")) &&
          /\.set\(|\.delete\(/.test(readFileSync(full, "utf8"))
        ) {
          offenders.push(full);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("V2-003.004: operational location resolution no longer takes its location from the Referer or the URL", () => {
    const legacy = read("src/features/locations/data/primary-location.ts");
    expect(legacy).not.toMatch(/parseExplicitLocationSelection/);
    expect(legacy).not.toMatch(/explicitSelection/);
    // the Referer is consulted only through the reject-only consistency hint
    expect(legacy).toMatch(/parseRequestWorkspaceHint/);
    expect(legacy).toMatch(/hintAgreesWithContext/);
    expect(legacy).toMatch(/readActiveContextCookieValue/);
    const domain = read("src/features/context/domain/request-consistency.ts");
    expect(domain).not.toMatch(/return\s*\{[^}]*locationId:\s*hint/);
  });

  it("V2-003.004: sign-in and sign-out routes expire the context cookie; clients sign out through the ordered helper", () => {
    for (const file of [
      "src/app/api/auth/signout/route.ts",
      "src/app/api/auth/passcode/route.ts",
      "src/app/api/auth/register/route.ts",
    ]) {
      expect(read(file), file).toMatch(/clearActiveContextCookie\(\)/);
    }
    const app = read("src/components/restaurant-operations-app.tsx");
    expect(app).not.toMatch(/fetch\("\/api\/auth\/signout"/);
    expect(app).toMatch(/requestSignOut\(\)/);
    const login = read("src/components/login-screen.tsx");
    expect(login).toMatch(/settleSignOut\(\)/);
  });

  it("V2-003.005: the cross-tab layer is a notification channel only -- no storage, no cookie access, no ids", () => {
    for (const file of [
      "src/features/context/components/context-sync-channel.ts",
      "src/features/context/domain/context-sync.ts",
      "src/features/context/components/history-traversal.ts",
    ]) {
      const source = read(file);
      expect(source, file).not.toMatch(
        /document\.cookie|localStorage|sessionStorage|ACTIVE_CONTEXT_COOKIE|indexedDB/,
      );
      expect(source, file).not.toMatch(/organizationId|locationId|profileId/);
    }
    // A received event may only schedule a SERVER check: the guard never
    // calls the selection/clear actions itself and touches no storage.
    const guard = read(
      "src/features/context/components/context-sync-guard.tsx",
    );
    expect(guard).not.toMatch(/document\.cookie|localStorage|sessionStorage/);
    expect(guard).not.toMatch(
      /setActiveContextAction|clearActiveContextAction/,
    );
    expect(guard).toMatch(/verifyWorkspaceContextAction/);
  });

  it("V2-003.005: the consistency helper never uses a privileged client, a query or a cookie, and resolves the location only through getPrimaryLocation", () => {
    const helper = read("src/features/context/data/workspace-expectation.ts");
    expect(helper).not.toMatch(
      /service[_-]?role|supabase\/admin|createAdminClient|\.from\(|\.rpc\(/i,
    );
    expect(helper).not.toMatch(/cookies?\(|\.set\(|\.delete\(/);
    expect(helper).toMatch(/getPrimaryLocation/);
    expect(read("src/features/context/domain/context-navigation.ts")).toMatch(
      /export function recoveryHref/,
    );
  });

  it("V2-003.005: the Tasks write path checks the workspace expectation before it touches the database", () => {
    const actions = read("src/features/tasks/actions/tasks-actions.ts");
    const write = actions.slice(
      actions.indexOf("export async function runTaskCommandAction"),
    );
    expect(write.indexOf("checkWorkspace(")).toBeGreaterThan(-1);
    expect(write.indexOf("checkWorkspace(")).toBeLessThan(
      write.indexOf("runCommand("),
    );
    // the verified location comes from the check, not a direct lookup
    expect(actions).not.toMatch(/getPrimaryLocation/);
  });
});
