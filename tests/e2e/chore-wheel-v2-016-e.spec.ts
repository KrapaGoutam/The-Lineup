import { expect, test, type Page } from "@playwright/test";
import { openTasksView } from "./support/tasks-nav";

// V2.0.16 Pass 2 browser coverage in demo mode (the in-memory engine mirrors the RPCs):
// E2 delete an unused board, E3 correct the open run with a reason, E1 next-run notice.
// The database, concurrency and RLS boundary are covered by pgTAP 0103-0105 and
// tests/local/chore-wheel-v2-016-e.local.test.ts. Demo passcode 2468 = Maya Singh (manager).

async function signIn(page: Page, passcode: string) {
  await page.goto("/");
  await page.waitForSelector('body[data-hydrated="true"]');
  await page.getByLabel("Restaurant passcode").fill(passcode);
  await expect(
    page.getByRole("button", { name: "Account and quick settings" }).first(),
  ).toBeVisible({ timeout: 60000 });
}

async function openTasksTab(page: Page, name: string) {
  await page.getByRole("button", { name: "Tasks", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await openTasksView(page, name);
}

const isPhone = () => test.info().project.name === "server-mobile";

test("manager deletes a board nobody used", async ({ page }) => {
  test.skip(isPhone(), "Manager setup is exercised on desktop and tablet.");
  await signIn(page, "2468");
  await openTasksTab(page, "Manage");
  await page.getByRole("button", { name: "Boards", exact: true }).click();

  await page.getByRole("button", { name: "New board" }).click();
  const dialog = page.getByRole("dialog", { name: "New board" });
  await dialog.getByLabel("Board name").fill("Scratch board");
  await dialog.getByRole("button", { name: "Create board" }).click();
  await expect(dialog).toBeHidden();
  const item = page
    .getByTestId("chore-board-item")
    .filter({ hasText: "Scratch board" });
  await expect(item).toBeVisible();

  // The board has never been used, so Delete is offered (the server still decides).
  await expect(item.getByTestId("chore-board-delete")).toBeVisible();
  await item.getByTestId("chore-board-delete").click();
  const confirm = page.getByRole("dialog", {
    name: "Delete this board for good?",
  });
  await expect(confirm).toContainText("A record of who deleted it is kept");
  await confirm.getByRole("button", { name: "Delete board" }).click();
  await expect(confirm).toBeHidden();
  await expect(
    page.getByTestId("chore-board-item").filter({ hasText: "Scratch board" }),
  ).toHaveCount(0);
});

test("manager corrects a check of the open run with a reason", async ({
  page,
}) => {
  test.skip(
    isPhone(),
    "The correction dialog is exercised on desktop and tablet.",
  );
  await signIn(page, "2468");
  await openTasksTab(page, "Chore Wheel");
  await page.getByTestId("chore-correct-run").click();
  const dialog = page.getByRole("dialog", { name: "Correct a check" });
  await expect(dialog).toBeVisible();

  const confirm = dialog.getByTestId("chore-correct-confirm");
  // A reason is mandatory: the button stays disabled until one is given.
  await expect(confirm).toBeDisabled();
  const state = await dialog.getByTestId("chore-correct-state").textContent();
  await dialog
    .getByTestId("chore-correct-reason")
    .fill("Ticked the wrong bucket");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(dialog.getByTestId("chore-correct-done")).toContainText(
    /is now marked (not )?done for/,
  );
  // The same cell now reads the other way round.
  const after = await dialog.getByTestId("chore-correct-state").textContent();
  expect(after).not.toBe(state);
});

test("the board editor says edits apply from the next run", async ({
  page,
}) => {
  test.skip(isPhone(), "Manager setup is exercised on desktop and tablet.");
  await signIn(page, "2468");
  await openTasksTab(page, "Manage");
  await page.getByRole("button", { name: "Chores / Rows" }).click();
  await expect(page.getByTestId("chore-next-run-note")).toContainText(
    "Changes apply from the next run.",
  );
});
