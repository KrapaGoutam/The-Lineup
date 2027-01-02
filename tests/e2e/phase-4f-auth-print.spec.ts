import { expect, test, type Page } from "@playwright/test";

async function openSignIn(page: Page) {
  await page.goto("/");
  await page.waitForSelector('body[data-hydrated="true"]');
}

async function signInByKeypad(page: Page, pin: string) {
  await openSignIn(page);
  for (const digit of pin)
    await page.getByRole("button", { name: `Digit ${digit}` }).click();
}

test.describe("Option B sign-in (V2.0.16 Phase 4F)", () => {
  test("the keypad signs in by tapping alone: the fourth digit submits", async ({
    page,
  }) => {
    await signInByKeypad(page, "2468");
    await expect(
      page.getByRole("button", { name: "Account and quick settings" }).first(),
    ).toBeVisible({ timeout: 60000 });
  });

  test("Clear empties a partly entered PIN and a wrong PIN is rejected and cleared", async ({
    page,
  }) => {
    await openSignIn(page);
    const input = page.getByLabel("Restaurant passcode");
    await page.getByRole("button", { name: "Digit 2" }).click();
    await page.getByRole("button", { name: "Digit 4" }).click();
    await expect(input).toHaveValue("24");
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(input).toHaveValue("");

    await input.fill("0000");
    await expect(page.locator("[data-notice]")).toContainText("not recognized");
    await expect(input).toHaveValue("");
  });

  test("the PIN is never shown as digits", async ({ page }) => {
    await openSignIn(page);
    await page.getByRole("button", { name: "Digit 7" }).click();
    await expect(page.getByTestId("pin-slots")).not.toContainText("7");
    await expect(page.getByLabel("Restaurant passcode")).toHaveAttribute(
      "type",
      "password",
    );
  });
});

async function signInOwner(page: Page) {
  await openSignIn(page);
  await page.getByLabel("Restaurant passcode").fill("9999");
  await expect(
    page.getByRole("button", { name: "Account and quick settings" }).first(),
  ).toBeVisible({ timeout: 60000 });
}

async function openSettings(page: Page) {
  const desktop = page.getByRole("button", { name: "Settings", exact: true });
  if (await desktop.isVisible()) return desktop.click();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: /^Settings/ }).click();
}

test.describe("Print Management (V2.0.16 Phase 4F)", () => {
  test("owner configures a per-browser layout; required items are locked; reset restores the standard layout", async ({
    page,
  }) => {
    await signInOwner(page);
    await openSettings(page);
    await page.getByRole("button", { name: /Print Management/ }).click();
    await expect(
      page.getByRole("heading", { name: "Print Management" }),
    ).toBeVisible();

    for (const name of [/Cover page/, /Summary totals/, /Employee statements/])
      await expect(page.getByRole("checkbox", { name })).toBeDisabled();

    await page.getByRole("radio", { name: "A4" }).click();
    await page.getByRole("radio", { name: "Landscape" }).click();
    await page
      .getByRole("checkbox", { name: /Payments and adjustments ledger/ })
      .uncheck();
    await expect(page.getByTestId("pm-customized")).toBeVisible();
    await page.getByRole("button", { name: "Save as my default" }).click();
    await expect(page.getByRole("status")).toContainText("Saved");

    const stored = await page.evaluate(() =>
      Object.entries(localStorage).filter(([k]) =>
        k.startsWith("tl.print.v1."),
      ),
    );
    expect(stored).toHaveLength(1);
    expect(JSON.parse(stored[0]![1])).toMatchObject({
      paper: "a4",
      orientation: "landscape",
    });

    await page.getByRole("button", { name: "Reset to default" }).click();
    await expect(page.getByRole("radio", { name: "Letter" })).toBeChecked();
    expect(
      await page.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.startsWith("tl.print.v1.")),
      ),
    ).toHaveLength(0);
  });

  test("a manager does not get Print Management (owner-only)", async ({
    page,
  }) => {
    await openSignIn(page);
    await page.getByLabel("Restaurant passcode").fill("2468");
    await expect(
      page.getByRole("button", { name: "Account and quick settings" }).first(),
    ).toBeVisible({ timeout: 60000 });
    await openSettings(page);
    await expect(
      page.getByRole("heading", { name: "Settings", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Print Management/ }),
    ).toHaveCount(0);
  });
});
