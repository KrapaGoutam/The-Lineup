import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
} from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";

const url = process.env.LOCAL_SUPABASE_URL ?? "";
const secret = process.env.LOCAL_SUPABASE_SERVICE_KEY ?? "";
const pepper = process.env.APP_PIN_PEPPER ?? "";

function must<R extends { data: unknown; error: { message: string } | null }>(
  result: R,
): NonNullable<R["data"]> {
  if (result.error) throw new Error(result.error.message);
  return result.data as NonNullable<R["data"]>;
}

async function openSettings(page: Page) {
  await page
    .getByRole("navigation", { name: "Management sections" })
    .getByRole("button", { name: "Settings", exact: true })
    .click();
}

async function managementPin(page: Page, pin: string) {
  await page.getByLabel("Your 4-digit PIN").fill(pin);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("real PIN management lifecycle, permissions, workspace and employee isolation", async ({
  page,
  browser,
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
  let managerContext: BrowserContext | undefined;
  const hmac = (value: string) =>
    createHmac("sha256", pepper).update(value).digest("hex");
  const usedPins = new Set<string>();
  async function unusedPin() {
    for (let attempt = 0; attempt < 50; attempt++) {
      const pin = String(randomInt(10000)).padStart(4, "0");
      if (usedPins.has(pin)) continue;
      const account = must(
        await admin
          .from("personal_pin_accounts")
          .select("profile_id")
          .eq("locator", hmac(`global-pin:v1:${pin}`))
          .maybeSingle(),
      );
      if (!account) {
        usedPins.add(pin);
        return pin;
      }
    }
    throw new Error("No unused local test PIN found.");
  }
  const ownerPin = await unusedPin();
  const managerPinValue = await unusedPin();
  const assistantPin = await unusedPin();
  const employeePin = await unusedPin();
  const wrongPin = await unusedPin();

  async function actor(name: string, pin: string) {
    const email = `kmg-${suffix}-${name}@harness.invalid`;
    const user = must(
      await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        password: randomBytes(32).toString("hex"),
      }),
    ).user!;
    must(
      await admin.from("profiles").insert({ id: user.id, display_name: name }),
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

  try {
    const owner = await actor("Owner", ownerPin);
    const manager = await actor("Manager", managerPinValue);
    const assistant = await actor("Assistant", assistantPin);
    const employee = await actor("Employee", employeePin);
    const org = must(
      await admin
        .from("organizations")
        .insert({
          name: "Management QA",
          slug: `management-qa-${suffix}`,
          created_by: owner,
        })
        .select("id")
        .single(),
    );
    const locations = must(
      await admin
        .from("locations")
        .insert([
          {
            organization_id: org.id,
            name: "Physical branch",
            time_zone: "America/Chicago",
          },
          {
            organization_id: org.id,
            name: "Temporary branch",
            time_zone: "America/Chicago",
          },
        ])
        .select("id,name"),
    );
    const home = locations.find((l) => l.name === "Physical branch")!.id;
    const other = locations.find((l) => l.name === "Temporary branch")!.id;
    must(
      await admin.from("memberships").insert([
        { organization_id: org.id, profile_id: owner, roles: ["owner"] },
        { organization_id: org.id, profile_id: manager, roles: ["server"] },
        {
          organization_id: org.id,
          profile_id: assistant,
          roles: ["shift_manager"],
        },
        { organization_id: org.id, profile_id: employee, roles: ["server"] },
      ]),
    );
    must(
      await admin.from("location_memberships").insert([
        { location_id: home, profile_id: manager, role: "manager" },
        { location_id: home, profile_id: assistant, role: "assistant_manager" },
        { location_id: home, profile_id: employee, role: "staff" },
      ]),
    );
    async function pair(browserContext: BrowserContext, name: string) {
      const token = randomBytes(32).toString("hex");
      const device = must(
        await admin
          .from("kiosk_devices")
          .insert({
            organization_id: org.id,
            location_id: home,
            name,
            device_token_hash: createHash("sha256").update(token).digest("hex"),
          })
          .select("id")
          .single(),
      );
      await browserContext.addCookies([
        {
          name: "lineup_kiosk_device",
          value: token,
          domain: "localhost",
          path: "/",
          httpOnly: true,
          sameSite: "Lax",
        },
      ]);
      return device.id;
    }
    const device = await pair(context, "Owner station");
    managerContext = await browser.newContext();
    await pair(managerContext, "Manager station");
    const managerPage = await managerContext.newPage();
    await page.goto("/kiosk");
    await page.getByRole("button", { name: "Management sign-in" }).click();
    await managementPin(page, wrongPin);
    await expect(
      page.getByText("PIN not recognized.", { exact: true }),
    ).toBeVisible();
    const [loginResponse] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          new URL(response.url()).pathname === "/kiosk/manage",
      ),
      managementPin(page, ownerPin),
    ]);
    await openSettings(page);
    await expect(
      page.getByRole("switch", { name: "Manager access" }),
    ).toHaveAttribute("aria-checked", "false");
    const cookie = (await context.cookies()).find(
      (c) => c.name === "lineup_kiosk_mgmt",
    )!;
    expect(cookie.httpOnly).toBe(true);
    // WebKit's cookie inspection reports SameSite=None for this local cookie;
    // check the actual Set-Cookie attributes across engines without logging it.
    const cookieHeader = await loginResponse.headerValue("set-cookie");
    expect(
      Boolean(
        cookieHeader?.includes("lineup_kiosk_mgmt=") &&
          /SameSite=Strict/i.test(cookieHeader),
      ),
    ).toBe(true);
    expect(
      (await context.cookies()).some(
        (c) => c.name === "lineup_kiosk_session" || c.name.startsWith("sb-"),
      ),
    ).toBe(false);

    // A person returning to the public employee screen must never leave their
    // authority available to the next person who uses the kiosk.
    await page.goto("/kiosk");
    await page.getByRole("button", { name: "Management sign-in" }).click();
    await expect(page.getByLabel("Your 4-digit PIN")).toBeVisible();
    await managementPin(page, ownerPin);
    await openSettings(page);
    await expect(
      page.getByRole("switch", { name: "Manager access" }),
    ).toHaveAttribute("aria-checked", "false");

    await managerPage.goto(new URL("/kiosk/manage", page.url()).href);
    await managementPin(managerPage, managerPinValue);
    await expect(
      managerPage.getByText("Management access is unavailable for this PIN.", {
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole("switch", { name: "Manager access" }).click();
    await expect(
      page.getByRole("switch", { name: "Manager access" }),
    ).toHaveAttribute("aria-checked", "true");
    await managementPin(managerPage, assistantPin);
    await expect(
      managerPage.getByText("Management access is unavailable for this PIN.", {
        exact: true,
      }),
    ).toBeVisible();
    await managementPin(managerPage, managerPinValue);
    await expect(
      managerPage.getByText("Management workspace · Manager"),
    ).toBeVisible();
    await expect(managerPage.getByLabel("Switch workspace")).toHaveCount(0);
    await expect(
      managerPage.getByRole("switch", { name: "Manager access" }),
    ).toHaveCount(0);
    await page.getByRole("switch", { name: "Manager access" }).click();
    await expect(
      page.getByRole("switch", { name: "Manager access" }),
    ).toHaveAttribute("aria-checked", "false");
    await managerPage.reload();
    await expect(managerPage.getByLabel("Your 4-digit PIN")).toBeVisible();

    await page.getByLabel("Switch workspace").selectOption(other);
    await expect(
      page.getByRole("heading", { name: "Management QA / Temporary branch" }),
    ).toBeVisible();
    expect(
      must(
        await admin
          .from("kiosk_devices")
          .select("location_id")
          .eq("id", device)
          .single(),
      ).location_id,
    ).toBe(home);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Management QA / Temporary branch" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/kiosk$/);
    expect(
      (await context.cookies()).some((c) => c.name === "lineup_kiosk_mgmt"),
    ).toBe(false);
    await page.getByRole("button", { name: "Management sign-in" }).click();
    await expect(page.getByLabel("Your 4-digit PIN")).toBeVisible();
    await page.getByRole("link", { name: "Employee kiosk" }).click();
    await expect(page).toHaveURL(/\/kiosk$/);
    await page.reload();
    await expect(page.getByTestId("digit-1")).toBeEnabled();
    async function employeeSignIn() {
      for (const [index, digit] of [...employeePin].entries()) {
        await page.getByTestId(`digit-${digit}`).click();
        if (index < 3)
          await expect(page.getByTestId(`pin-dot-${index}`)).toHaveAttribute(
            "data-filled",
            "true",
          );
      }
    }
    await employeeSignIn();
    await expect(page.getByTestId("kiosk-attendance-screen")).toBeVisible();
    await page.getByTestId("clock-in-button").click();
    await expect(page.getByTestId("success-confirmation")).toBeVisible();
    const record = must(
      await admin
        .from("attendance_sessions")
        .select("location_id")
        .eq("profile_id", employee)
        .single(),
    );
    expect(record.location_id).toBe(home);
    await page.getByTestId("success-done-button").click();
    await employeeSignIn();
    await expect(page.getByTestId("clock-out-button")).toBeVisible();
    await page.getByTestId("clock-out-button").click();
    // Phase 4D: Clock Out needs an inline confirmation tap.
    await page.getByTestId("clock-out-confirm-button").click();
    await expect(
      page.getByRole("heading", { name: "Successfully Clocked Out!" }),
    ).toBeVisible();
  } finally {
    // Attendance events are immutable and tenant deletion is restricted once
    // attendance exists. The explicitly disposable stack is reset or discarded
    // by the caller after the complete browser suite rather than altering audit data.
    await managerContext?.close();
  }
});
