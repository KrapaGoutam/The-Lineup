import type { Page } from "@playwright/test";

/**
 * The Inventory table now opens on the compact standard layout (Phase 4E).
 * Specs that exercise per-column filters, sorting or inline edit of columns
 * outside that layout first choose "Show all" in the Columns panel, exactly as
 * a person would.
 */
export async function showAllInventoryColumns(page: Page) {
  await page.getByRole("button", { name: "Columns", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Choose columns" });
  await panel.getByRole("button", { name: "Show all", exact: true }).click();
  await panel.getByRole("button", { name: "Apply", exact: true }).click();
}
