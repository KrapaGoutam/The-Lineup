import type { Locator, Page } from "@playwright/test";

/**
 * Team rows keep every administrative action behind one "Actions for <name>"
 * menu (V2.0.16 Phase 4F). Opens that menu and returns the menu item whose
 * accessible name is `itemName` (the names are the same strings the inline
 * buttons used to have, e.g. "Rename Mia Chen").
 */
export async function teamAction(
  page: Page,
  member: string,
  itemName: string | RegExp,
): Promise<Locator> {
  await page.getByRole("button", { name: `Actions for ${member}` }).click();
  return page.getByRole("menuitem", { name: itemName });
}

/** Opens every visible "Actions for ..." menu in turn and returns the count of items matching `itemName`. */
export async function countTeamMenuItems(
  page: Page,
  itemName: string | RegExp,
): Promise<number> {
  const triggers = page.getByRole("button", { name: /^Actions for / });
  const total = await triggers.count();
  let matches = 0;
  for (let i = 0; i < total; i++) {
    await triggers.nth(i).click();
    matches += await page.getByRole("menuitem", { name: itemName }).count();
    await page.keyboard.press("Escape");
  }
  return matches;
}
