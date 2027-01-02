import { expect, test, type Locator, type Page } from "@playwright/test";

// V2.0.16 Phase 4E: moving a product placement (drag-and-drop on desktop, the
// Move Placement dialog everywhere, including touch) only changes WHERE a
// product sits. It must never change a stock count. Demo passcode 2468 = manager.
// Cooler 1 (Main), top shelf: Tito's (slot 1, L1) and Casamigos (slot 2), slots 3-4 empty.

async function openTopShelf(page: Page) {
  await page.goto("/");
  await page.waitForSelector('body[data-hydrated="true"]');
  await page.getByLabel("Restaurant passcode").fill("2468");
  await expect(
    page.getByRole("button", { name: "Account and quick settings" }).first(),
  ).toBeVisible({ timeout: 60000 });
  const dock = page.getByRole("navigation", { name: "Mobile navigation" });
  if (await dock.isVisible()) {
    await dock.getByRole("button", { name: "More" }).click();
    await page
      .getByRole("dialog", { name: "More" })
      .getByRole("button", { name: "Bar Inventory" })
      .click();
  } else {
    await page
      .locator('[data-nav-tier="secondary"]')
      .filter({ hasText: "Bar Inventory" })
      .click();
  }
  await page.getByRole("tab", { name: "Inventory", exact: true }).click();
  await page.getByRole("button", { name: "Cooler Layout" }).click();
  await page
    .getByRole("button", { name: /View Rack/ })
    .first()
    .click();
  return page
    .getByRole("heading", { name: "Top Shelf - Spirits" })
    .locator("xpath=ancestor::div[contains(@class,'rounded-lg')][1]");
}

const slots = (shelf: Locator) =>
  shelf.locator(
    '[data-testid="placement-tile"], [data-testid="empty-slot-tile"]',
  );

async function stockNote(page: Page) {
  return page.getByRole("note").innerText();
}

test("Move Placement changes where a product sits and never its stock", async ({
  page,
}) => {
  const shelf = await openTopShelf(page);
  await expect(slots(shelf).nth(0)).toContainText("Tito's Handmade Vodka");
  await expect(slots(shelf).nth(0)).toContainText("2 on hand");
  const noteBefore = await stockNote(page);

  await page
    .getByRole("button", { name: "Move Tito's Handmade Vodka", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Move Placement" });
  await expect(dialog).toContainText("never changes the stock count");
  await dialog.getByLabel("Slot Number").fill("4");
  await dialog.getByRole("button", { name: "Update Placement" }).click();
  await expect(dialog).toBeHidden();

  // Slot 1 is empty now and Tito's sits in slot 4, with the same counts.
  await expect(slots(shelf).nth(0)).toHaveAttribute(
    "data-testid",
    "empty-slot-tile",
  );
  await expect(slots(shelf).nth(3)).toContainText("Tito's Handmade Vodka");
  await expect(slots(shelf).nth(3)).toContainText("2 on hand");
  await expect(slots(shelf).nth(3)).toContainText("1 backup");
  expect(await stockNote(page)).toBe(noteBefore);
});

test("dragging a placement onto an empty slot moves it without changing stock (desktop pointer)", async ({
  page,
}) => {
  test.skip(
    test.info().project.name !== "desktop",
    "native drag-and-drop is a desktop-pointer feature; touch uses Move Placement",
  );
  const shelf = await openTopShelf(page);
  const noteBefore = await stockNote(page);
  const tito = slots(shelf).nth(0);
  await expect(tito).toContainText("Tito's Handmade Vodka");
  await tito.dragTo(slots(shelf).nth(2));
  await expect(slots(shelf).nth(0)).toHaveAttribute(
    "data-testid",
    "empty-slot-tile",
  );
  await expect(slots(shelf).nth(2)).toContainText("Tito's Handmade Vodka");
  await expect(slots(shelf).nth(2)).toContainText("2 on hand");
  expect(await stockNote(page)).toBe(noteBefore);
});

test("the Move control is a real labelled button on every placement (touch and keyboard)", async ({
  page,
}) => {
  const shelf = await openTopShelf(page);
  const move = shelf.getByRole("button", { name: /^Move (?!shelf )/ });
  await expect(move).toHaveCount(2);
  const box = await move.first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(36);
  await move.first().focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Move Placement" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
