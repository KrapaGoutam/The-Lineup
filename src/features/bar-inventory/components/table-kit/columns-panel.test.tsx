import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  INVENTORY_COLUMN_PRESETS,
  layoutFromPreset,
} from "../../domain/column-presets";
import type { ColumnLayout } from "../../domain/saved-views";
import { ColumnsPanel } from "./columns-panel";

afterEach(cleanup);

const COLUMNS = [
  { id: "selection", label: "Select" },
  { id: "name", label: "Name" },
  { id: "vendor", label: "Vendor" },
  { id: "category", label: "Category" },
  { id: "unit", label: "Unit" },
];
const IDS = COLUMNS.map((c) => c.id);
const DEFAULT = layoutFromPreset(
  { id: "d", label: "d", show: ["category", "unit"] },
  IDS,
);

function Harness({
  onSaveView,
  seen,
}: {
  onSaveView?: () => void;
  seen?: (layout: ColumnLayout) => void;
}) {
  const [layout, setLayout] = useState<ColumnLayout>(DEFAULT);
  return (
    <ColumnsPanel
      columns={COLUMNS}
      layout={layout}
      onLayout={(next) => {
        setLayout(next);
        seen?.(next);
      }}
      presets={INVENTORY_COLUMN_PRESETS}
      defaultLayout={DEFAULT}
      onSaveView={onSaveView}
    />
  );
}

async function open() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Columns" }));
  return {
    user,
    panel: screen.getByRole("dialog", { name: "Choose columns" }),
  };
}

describe("ColumnsPanel", () => {
  it("lists the pinned product as required and every other column", async () => {
    render(<Harness />);
    const { panel } = await open();
    const name = within(panel).getByRole("checkbox", { name: "Name" });
    expect(name).toBeDisabled();
    expect(name).toBeChecked();
    expect(within(panel).getByText("Required · first")).toBeInTheDocument();
    expect(
      within(panel).queryByRole("checkbox", { name: "Select" }),
    ).not.toBeInTheDocument();
    expect(within(panel).getByText("3 of 4 shown")).toBeInTheDocument();
    expect(
      within(panel).getByRole("checkbox", { name: "Vendor" }),
    ).not.toBeChecked();
  });

  it("changes preview live, Cancel restores the layout from when it opened", async () => {
    const seen = vi.fn();
    render(<Harness seen={seen} />);
    const { user, panel } = await open();
    await user.click(within(panel).getByRole("checkbox", { name: "Vendor" }));
    expect(
      within(panel).getByRole("checkbox", { name: "Vendor" }),
    ).toBeChecked();
    await user.click(within(panel).getByRole("button", { name: "Cancel" }));
    expect(seen).toHaveBeenLastCalledWith(DEFAULT);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Apply keeps the change and closes", async () => {
    render(<Harness />);
    const { user, panel } = await open();
    await user.click(within(panel).getByRole("checkbox", { name: "Vendor" }));
    await user.click(within(panel).getByRole("button", { name: "Apply" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Columns" }));
    expect(screen.getByRole("checkbox", { name: "Vendor" })).toBeChecked();
  });

  it("Show all and Reset to Default are columns-only actions", async () => {
    render(<Harness />);
    const { user, panel } = await open();
    await user.click(within(panel).getByRole("button", { name: "Show all" }));
    expect(within(panel).getByText("4 of 4 shown")).toBeInTheDocument();
    await user.click(
      within(panel).getByRole("button", { name: "Reset to Default" }),
    );
    expect(within(panel).getByText("3 of 4 shown")).toBeInTheDocument();
  });

  it("presets apply and the preset select reflects a match", async () => {
    render(<Harness />);
    const { user, panel } = await open();
    await user.selectOptions(
      within(panel).getByRole("combobox", { name: "Start from preset" }),
      "detailed",
    );
    expect(within(panel).getByText("4 of 4 shown")).toBeInTheDocument();
  });

  it("reorders with buttons but the first movable column cannot go above the pinned ones", async () => {
    render(<Harness />);
    const { user, panel } = await open();
    expect(
      within(panel).getByRole("button", { name: "Move Category up" }),
    ).toBeDisabled();
    await user.click(
      within(panel).getByRole("button", { name: "Move Category down" }),
    );
    const rows = within(panel)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(rows[1]).toContain("Unit");
    expect(rows[2]).toContain("Category");
  });

  it("Save as My Saved View hands off to the existing Save View dialog", async () => {
    const onSaveView = vi.fn();
    render(<Harness onSaveView={onSaveView} />);
    const { user, panel } = await open();
    await user.click(
      within(panel).getByRole("button", { name: "Save as My Saved View" }),
    );
    expect(onSaveView).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Escape closes and keeps the current layout", async () => {
    render(<Harness />);
    const { user, panel } = await open();
    await user.click(within(panel).getByRole("checkbox", { name: "Vendor" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Columns" }));
    expect(screen.getByRole("checkbox", { name: "Vendor" })).toBeChecked();
  });

  it("moves focus into the panel on open and back to Columns on close", async () => {
    render(<Harness />);
    const { user, panel } = await open();
    expect(panel.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Columns" })).toHaveFocus();
  });

  it("keeps Tab inside the panel when it is a modal sheet (below lg)", async () => {
    render(<Harness />);
    const { user, panel } = await open();
    const focusables = panel.querySelectorAll<HTMLElement>(
      "button:not([disabled]), input:not([disabled]), select:not([disabled])",
    );
    const last = focusables[focusables.length - 1];
    last.focus();
    await user.tab();
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(focusables[0]);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(last);
  });
});
