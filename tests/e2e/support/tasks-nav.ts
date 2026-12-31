import { expect, type Page } from "@playwright/test";

/**
 * Tasks views: a left rail on wide screens, a bottom sheet behind the "Tasks view"
 * button below 1024px. These helpers work on both.
 */
export async function openTasksView(page: Page, name: string) {
  const trigger = page.getByRole("button", { name: /^View:/ });
  if (await trigger.isVisible()) {
    await trigger.click();
    await page
      .getByRole("dialog", { name: "Tasks views" })
      .getByRole("button", { name, exact: true })
      .click();
  } else {
    await page
      .getByRole("navigation", { name: "Tasks sections" })
      .getByRole("button", { name, exact: true })
      .click();
  }
}

/** Whether a Tasks view is offered to this user (opens and closes the sheet on mobile). */
export async function expectTasksViewOffered(
  page: Page,
  name: string,
  offered: boolean,
) {
  const trigger = page.getByRole("button", { name: /^View:/ });
  const sheet = await trigger.isVisible();
  const scope = sheet
    ? page.getByRole("dialog", { name: "Tasks views" })
    : page.getByRole("navigation", { name: "Tasks sections" });
  if (sheet) await trigger.click();
  const button = scope.getByRole("button", { name, exact: true });
  if (offered) await expect(button).toBeVisible();
  else await expect(button).toHaveCount(0);
  if (sheet) await page.keyboard.press("Escape");
}
