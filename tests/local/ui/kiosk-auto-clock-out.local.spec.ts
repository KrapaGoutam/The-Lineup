import { execFileSync } from "node:child_process";
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
} from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";

const url = process.env.LOCAL_SUPABASE_URL ?? "";
const secret = process.env.LOCAL_SUPABASE_SERVICE_KEY ?? "";
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY ?? "";
const pepper = process.env.APP_PIN_PEPPER ?? "";
const ZONE = "America/Chicago";

function must<R extends { data: unknown; error: { message: string } | null }>(
  result: R,
): NonNullable<R["data"]> {
  if (result.error) throw new Error(result.error.message);
  return result.data as NonNullable<R["data"]>;
}

function localDate(offsetDays: number) {
  const base = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(base);
}

const container = process.env.P3_DB_CONTAINER ?? "";

/** Direct SQL as the database owner. The engine and its tables are deliberately not reachable over the API. */
function psql(sql: string): string {
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
    ],
    { input: sql, encoding: "utf8" },
  ).trim();
}

async function tab(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Management sections" })
    .getByRole("button", { name, exact: true })
    .click();
}

test("automatic clock-out: owner configures, engine closes, owner confirms in the review inbox", async ({
  page,
  context,
}) => {
  if (
    !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url) ||
    process.env.KIOSK_MANAGEMENT_DISPOSABLE_DB !== "1" ||
    !container ||
    !secret ||
    pepper.length < 32
  )
    throw new Error(
      "Explicit disposable local Supabase opt-in, P3_DB_CONTAINER and test PIN pepper required",
    );
  const admin = createClient<Database>(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const suffix = randomUUID().slice(0, 8);
  const hmac = (v: string) =>
    createHmac("sha256", pepper).update(v).digest("hex");

  async function freePin() {
    for (let i = 0; i < 50; i++) {
      const pin = String(randomInt(10000)).padStart(4, "0");
      const hit = await admin
        .from("personal_pin_accounts")
        .select("profile_id")
        .eq("locator", hmac(`global-pin:v1:${pin}`))
        .maybeSingle();
      if (!hit.data) return pin;
    }
    throw new Error("no free PIN");
  }
  async function person(name: string, pin: string) {
    const email = `kam-${suffix}-${name}@harness.invalid`;
    const user = must(
      await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        password: randomBytes(32).toString("hex"),
      }),
    ).user!;
    must(
      await admin
        .from("profiles")
        .insert({ id: user.id, display_name: `${name} ${suffix}` }),
    );
    must(
      await admin.auth.admin.updateUserById(user.id, {
        password: hmac(`authpw:person:${user.id}:${pin}`),
      }),
    );
    const locator = hmac(`global-pin:v1:${pin}`);
    must(
      await admin
        .from("personal_pin_accounts")
        .insert({ profile_id: user.id, synthetic_email: email, locator }),
    );
    must(
      await admin
        .from("personal_pin_claims")
        .insert({ profile_id: user.id, locator }),
    );
    return user.id;
  }

  const ownerPin = await freePin();
  const owner = await person("Owner", ownerPin);
  const alice = await person("Alice", await freePin());
  const bob = await person("Bob", await freePin());
  const org = must(
    await admin
      .from("organizations")
      .insert({
        name: "Attendance QA",
        slug: `att-qa-${suffix}`,
        created_by: owner,
      })
      .select("id")
      .single(),
  );
  const loc = must(
    await admin
      .from("locations")
      .insert({ organization_id: org.id, name: "Main branch", time_zone: ZONE })
      .select("id")
      .single(),
  );
  must(
    await admin.from("memberships").insert([
      { organization_id: org.id, profile_id: owner, roles: ["owner"] },
      { organization_id: org.id, profile_id: alice, roles: ["server"] },
      { organization_id: org.id, profile_id: bob, roles: ["server"] },
    ]),
  );
  must(
    await admin.from("location_memberships").insert([
      { location_id: loc.id, profile_id: alice, role: "staff" },
      { location_id: loc.id, profile_id: bob, role: "staff" },
    ]),
  );
  const token = randomBytes(32).toString("hex");
  must(
    await admin.from("kiosk_devices").insert({
      organization_id: org.id,
      location_id: loc.id,
      name: "Attendance station",
      device_token_hash: createHash("sha256").update(token).digest("hex"),
    }),
  );
  await context.addCookies([
    {
      name: "lineup_kiosk_device",
      value: token,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  // ---- the owner signs in to management at the kiosk
  await page.goto("/kiosk");
  await page.getByRole("button", { name: "Management sign-in" }).click();
  await page.getByLabel("Your 4-digit PIN").fill(ownerPin);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  // ---- Settings: configure Monday, copy to every other day, switch on, save
  await tab(page, "Settings");
  await expect(
    page.getByRole("heading", { name: "Automatic clock-out" }),
  ).toBeVisible();
  await expect(page.getByText(/service is not running yet/)).toBeVisible();
  await page.getByLabel("Monday recorded clock-out time").fill("22:30");
  await page
    .getByRole("button", { name: "Copy Monday times to other days" })
    .click();
  const copy = page.getByRole("group", { name: /Copy Monday/ });
  for (const day of [
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ])
    await copy.getByLabel(day).check();
  await page.getByRole("button", { name: "Apply to selected days" }).click();
  await expect(page.getByLabel("Sunday recorded clock-out time")).toHaveValue(
    "22:30",
  );
  await page
    .getByRole("switch", { name: /Automatic clock-out for this workspace/ })
    .click();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  expect(
    psql(
      `select enabled || ',' || revision from public.kiosk_auto_clock_out_settings where location_id = '${loc.id}'`,
    ),
  ).toBe("true,1");
  expect(
    psql(
      `select count(*) from public.kiosk_auto_clock_out_schedule where location_id = '${loc.id}' and fallback_time = '22:30' and deadline_time = '23:59'`,
    ),
  ).toBe("7");

  // ---- the operator switches the service on and back-dates the harness enablement; an
  //      employee left yesterday's shift open
  psql(`
    update public.kiosk_auto_clock_out_control set enabled = true;
    update public.kiosk_auto_clock_out_settings set enabled_at = now() - interval '10 days' where location_id = '${loc.id}';
    update public.kiosk_auto_clock_out_schedule set effective_from = '2000-01-01' where location_id = '${loc.id}';
    insert into public.attendance_sessions(organization_id, location_id, profile_id, service_date, status, clock_in_at, created_by)
    values ('${org.id}', '${loc.id}', '${alice}', '${localDate(-1)}', 'active',
      ('${localDate(-1)} 14:00')::timestamp at time zone '${ZONE}', '${owner}');
  `);

  // ---- preview is a read-only projection
  // The management session survives a reload (Phase 1), so no second sign-in is needed.
  await page.reload();
  await tab(page, "Settings");
  await page
    .getByRole("button", { name: "Preview what would happen now" })
    .click();
  await expect(
    page.getByText(/Projection — nothing was changed/),
  ).toBeVisible();
  await expect(page.getByText("Would be closed")).toBeVisible();
  expect(
    psql(
      `select status from public.attendance_sessions where profile_id = '${alice}'`,
    ),
  ).toBe("active");

  // ---- the scheduled engine tick (the real pg_cron job is proven on hosted DEV)
  // The engine is global, so earlier runs on a shared test database may add to the count.
  expect(
    Number(
      psql(`select private.kiosk_auto_clock_out_run('manual') ->> 'closed'`),
    ),
  ).toBeGreaterThanOrEqual(1);
  expect(
    psql(
      `select status || ',' || (clock_out_at at time zone '${ZONE}')::time from public.attendance_sessions where profile_id = '${alice}'`,
    ),
  ).toBe("auto_clocked_out,22:30:00");

  // ---- the review inbox shows it as awaiting a person, then the owner confirms
  await tab(page, "Auto clock-out review");
  await expect(
    page.getByRole("heading", { name: "Automatic Clock-Out Review" }),
  ).toBeVisible();
  const card = page
    .getByRole("listitem")
    .filter({ hasText: `Alice ${suffix}` });
  await expect(card.getByText("Needs review")).toBeVisible();
  await expect(card.getByText(/Not counted for payroll/)).toBeVisible();
  await card.getByRole("button", { name: /^Confirm clock-out for/ }).click();
  await expect(page.getByText(/was confirmed/)).toBeVisible();
  expect(
    psql(
      `select s.status || ',' || i.review_state from public.attendance_sessions s join public.kiosk_auto_clock_out_items i on i.session_id = s.id where s.profile_id = '${alice}'`,
    ),
  ).toBe("completed,confirmed");
  // The history keeps the automatic close and the human confirmation.
  expect(
    psql(
      `select count(*) from public.attendance_events e join public.attendance_sessions s on s.id = e.session_id where s.profile_id = '${alice}' and e.source = 'system' and e.event_type = 'clock_out'`,
    ),
  ).toBe("1");
  await page.getByRole("button", { name: "Resolved" }).click();
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: `Alice ${suffix}` })
      .getByText("Confirmed", { exact: true }),
  ).toBeVisible();

  // ---- direct, unauthenticated calls to the new guarded functions are denied
  if (anonKey) {
    const anon = createClient(url, anonKey, {
      auth: { persistSession: false },
    });
    for (const fn of [
      "kiosk_management_auto_settings_read",
      "kiosk_management_auto_preview",
    ]) {
      const r = await anon.rpc(
        fn as never,
        {
          p_token_hash: "x".repeat(64),
          p_device_hash: "x".repeat(64),
        } as never,
      );
      expect(r.error).not.toBeNull();
    }
  }
});
