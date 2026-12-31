import { expect, test, type Page } from "@playwright/test";

/**
 * V2.0.16 Phase 4A Host Stand, driven in demo mode (deterministic, in-memory).
 * Demo seed: Mia (12, 15), Leo (8, 10), Ava (21 + 22), Noah (4); Ava is next.
 */

async function openAllocation(page: Page) {
  await page.goto("/");
  await page.waitForSelector('body[data-hydrated="true"]');
  await page.getByLabel("Restaurant passcode").fill("2468");
  const account = page
    .getByRole("button", { name: "Account and quick settings" })
    .first();
  await expect(account).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() =>
    document.querySelectorAll("nextjs-portal").forEach((n) => n.remove()),
  );
  const direct = page.getByRole("button", {
    name: /^Table Allocation$|^Allocation$/,
  });
  if (await direct.isVisible()) {
    await direct.click();
  } else {
    const more = page.getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") {
      await more.click();
    }
    await page
      .getByRole("button", { name: /^Table Allocation$|^Allocation$/ })
      .click();
  }
  await expect(page.getByText("Demo · Combined View")).toBeVisible();
}

const metric = async (page: Page, label: string) =>
  (
    await page
      .getByRole("region", { name: "Allocation metrics" })
      .getByText(label, { exact: true })
      .locator("xpath=following-sibling::p")
      .innerText()
  ).trim();

test.describe("Host Stand: views and secondary access", () => {
  test("Combined is the default; Grid and Floor are primary; Dashboard, Picker and Servers stay reachable", async ({
    page,
  }) => {
    await openAllocation(page);
    const views = page.getByRole("radiogroup", { name: "Allocation view" });
    await expect(views.getByRole("radio", { name: "Combined" })).toBeChecked();

    await views.getByRole("radio", { name: "Grid" }).click();
    await expect(page.getByText("Dinner rotation")).toBeVisible();
    await expect(
      page
        .getByRole("radiogroup", { name: "Allocation view" })
        .getByRole("radio", { name: "Grid" }),
    ).toBeChecked();

    await page.getByRole("radio", { name: "Floor" }).click();
    await expect(page.getByRole("group", { name: "Floor map" })).toBeVisible();

    await page.getByRole("radio", { name: "Combined" }).click();
    await page
      .getByRole("button", { name: "Open Allocation dashboard" })
      .click();
    await expect(
      page.getByRole("button", { name: "Back to Combined" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Back to Combined" }).click();

    await page.getByRole("button", { name: "Other views" }).click();
    await page.getByRole("menuitem", { name: "Servers" }).click();
    await expect(
      page.getByRole("button", { name: "Back to Combined" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Back to Combined" }).click();

    await page.getByRole("button", { name: "Other views" }).click();
    await page.getByRole("menuitem", { name: "Picker" }).click();
    await expect(
      page.getByRole("button", { name: "Back to Combined" }),
    ).toBeVisible();
  });
});

test.describe("Host Stand: contextual tray and End & assign", () => {
  test("End & assign is one step; a rapid double activation writes exactly once", async ({
    page,
  }) => {
    await openAllocation(page);
    await page.getByRole("button", { name: "Table T6, available" }).click();
    await page.getByRole("button", { name: "Assign", exact: true }).click();
    const tray = page.getByRole("region", { name: "Selected table actions" });
    await expect(tray.getByText("Occupied")).toBeVisible();
    expect(await metric(page, "Dine-in today")).toBe("8");

    await tray
      .getByRole("combobox", { name: "Server to give this table to" })
      .selectOption({ label: "Leo Park" });
    await tray
      .getByRole("button", { name: "End and assign T6 to Leo Park" })
      .dblclick();

    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Table T6, assigned to Leo Park" }),
    ).toBeVisible();
    // One new seating (8 -> 9), never two.
    expect(await metric(page, "Dine-in today")).toBe("9");
    await expect(
      page.getByRole("button", { name: "Table T6, assigned to Ava Brooks" }),
    ).toHaveCount(0);
  });

  test("the tray stays out of the way: it exists only with a selection and Escape-free dismiss works", async ({
    page,
  }) => {
    await openAllocation(page);
    await expect(
      page.getByRole("region", { name: "Selected table actions" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Table T7, available" }).click();
    await expect(
      page.getByRole("region", { name: "Selected table actions" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Deselect" }).click();
    await expect(
      page.getByRole("region", { name: "Selected table actions" }),
    ).toHaveCount(0);
  });
});

async function expectNoTileOverlap(map: import("@playwright/test").Locator) {
  const boxes = await map.getByRole("button").evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return {
        l: e.getAttribute("aria-label") ?? "",
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
      };
    }),
  );
  const overlaps: string[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!;
      const c = boxes[j]!;
      const ox = Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x);
      const oy = Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y);
      if (ox > 0.5 && oy > 0.5) overlaps.push(`${a.l} / ${c.l}`);
    }
  }
  expect(overlaps).toEqual([]);
}

test.describe("Host Stand: generic L-shaped floor", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("draws every table and the vertical bar, turns for display only, keeps names and one screen", async ({
    page,
  }) => {
    await openAllocation(page);
    const map = page.getByRole("group", { name: "Floor map" });
    await expect(map.getByRole("button")).toHaveCount(27);
    await expect(map.getByTestId("floor-bar-counter")).toBeVisible();
    for (const label of ["T1", "T19", "B1", "B8"]) {
      await expect(
        map.getByRole("button", { name: `Table ${label}, available` }),
      ).toBeVisible();
    }

    // The bar stools stand in one vertical line (turned to fit: a horizontal one).
    const turned = await map.getAttribute("data-rotated");
    const b1 = (await map
      .getByRole("button", { name: "Table B1, available" })
      .boundingBox())!;
    const b8 = (await map
      .getByRole("button", { name: "Table B8, available" })
      .boundingBox())!;
    if (turned === "true") expect(Math.abs(b1.y - b8.y)).toBeLessThan(2);
    else expect(Math.abs(b1.x - b8.x)).toBeLessThan(2);

    await expectNoTileOverlap(map);
    const turn = page.getByRole("button", { name: "Turn the floor plan" });
    await turn.click();
    await expectNoTileOverlap(map);
    await expect(map).toHaveAttribute(
      "data-rotated",
      turned === "true" ? "false" : "true",
    );
    // Display only: the same 27 named tables, still selectable.
    await expect(map.getByRole("button")).toHaveCount(27);
    await map.getByRole("button", { name: "Table B3, available" }).click();
    await expect(
      page.getByRole("region", { name: "Selected table actions" }),
    ).toContainText("B3");

    const overflow = await page.evaluate(() => ({
      v:
        document.documentElement.scrollHeight -
        document.documentElement.clientHeight,
      h:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    }));
    expect(overflow.v).toBeLessThanOrEqual(1);
    expect(overflow.h).toBeLessThanOrEqual(1);
  });
});
