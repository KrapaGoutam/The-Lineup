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

async function tab(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Management sections" })
    .getByRole("button", { name, exact: true })
    .click();
}

test("kiosk attendance management: add, bulk clock-out, void, views and denial", async ({
  page,
  context,
}) => {
  if (
    !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url) ||
    process.env.KIOSK_MANAGEMENT_DISPOSABLE_DB !== "1" ||
    !secret ||
    pepper.length < 32
  )
    throw new Error(
      "Explicit disposable local Supabase opt-in and test PIN pepper required",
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

  await page.goto("/kiosk");
  await page.getByRole("button", { name: "Management sign-in" }).click();
  await page.getByLabel("Your 4-digit PIN").fill(ownerPin);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  // Dashboard: exactly the eight required metrics.
  const labels = [
    "Currently Working",
    "On Break",
    "Total Clocked In",
    "Live Working Hours",
    "Employees Worked",
    "Completed Hours",
    "Missing Clock-Outs",
    "Automatic Clock-Outs",
  ];
  for (const label of labels)
    await expect(
      page.getByRole("heading", { name: label, exact: true }),
    ).toBeVisible();
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(
    labels.length,
  );

  // Add a completed shift for yesterday through the dialog.
  await tab(page, "Attendance");
  await page.getByRole("button", { name: "Add attendance" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Employee")
    .selectOption({ label: `Alice ${suffix}` });
  await dialog.getByLabel("Service date").fill(localDate(-1));
  await dialog.getByLabel("Clock in").fill("09:00");
  await dialog.getByLabel("Clock out").fill("17:00");
  await dialog.getByLabel(/Reason/).fill("Forgot to clock in");
  await dialog.getByRole("button", { name: "Add attendance" }).click();
  await expect(dialog).toBeHidden();
  const aliceRows = must(
    await admin
      .from("attendance_sessions")
      .select("id,status")
      .eq("profile_id", alice),
  );
  expect(aliceRows).toHaveLength(1);
  expect(aliceRows[0].status).toBe("completed");

  // Open shift for today, then All Clock Out from Bulk management.
  await page.getByRole("button", { name: "Add attendance" }).click();
  await dialog.getByLabel("Employee").selectOption({ label: `Bob ${suffix}` });
  await dialog.getByLabel("Service date").fill(localDate(0));
  await dialog.getByLabel("Clock in").fill("00:01");
  await dialog.getByLabel(/Still working/).check();
  await dialog.getByLabel(/Reason/).fill("Forgot to clock in");
  await dialog.getByRole("button", { name: "Add attendance" }).click();
  await expect(dialog).toBeHidden();

  await tab(page, "Bulk management");
  await page.getByRole("tab", { name: "Clock out" }).click();
  await page.getByRole("button", { name: /^All Clock Out/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Clock out 1$/ })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const bob1 = must(
    await admin
      .from("attendance_sessions")
      .select("status")
      .eq("profile_id", bob),
  );
  expect(bob1[0].status).toBe("completed");

  // Calendar and Timeline render for the workspace.
  await tab(page, "Calendar");
  await expect(page.getByRole("button", { name: "Monthly" })).toBeVisible();
  await tab(page, "Timeline");
  await expect(page.getByRole("heading", { name: /Timeline/i })).toBeVisible();

  // Void Bob's shift (today is always inside This week); the record is kept and marked voided.
  await tab(page, "Attendance");
  await page
    .getByRole("listitem")
    .filter({ hasText: `Bob ${suffix}` })
    .getByRole("button", { name: "Void" })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel(/Reason/)
    .fill("Entered by mistake");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Void shift" })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const voided = must(
    await admin
      .from("attendance_sessions")
      .select("status")
      .eq("profile_id", bob),
  );
  expect(voided[0].status).toBe("voided");

  // Direct, unauthenticated calls to the guarded functions are denied.
  if (anonKey) {
    const anon = createClient(url, anonKey, {
      auth: { persistSession: false },
    });
    const read = await anon.rpc("kiosk_management_attendance_read", {
      p_token: "x".repeat(64),
      p_device: "x".repeat(64),
      p_from: localDate(0),
      p_to: localDate(0),
    } as never);
    expect(read.error).not.toBeNull();
    const write = await anon.rpc("kiosk_management_attendance_write", {
      p_token: "x".repeat(64),
      p_device: "x".repeat(64),
      p_operation: "void",
      p_items: [],
      p_reason: "nope",
      p_batch_key: "forged-batch-key",
    } as never);
    expect(write.error).not.toBeNull();
  }
});
