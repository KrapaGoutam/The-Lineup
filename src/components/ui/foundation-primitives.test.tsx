import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDialog } from "./confirm-dialog";
import { Dialog } from "./dialog";
import { EmptyState } from "./empty-state";
import { ErrorState } from "./error-state";
import { Menu } from "./menu";
import { NumericKeypad } from "./numeric-keypad";
import { Popover } from "./popover";
import { SegmentedControl, ViewSwitcher } from "./segmented-control";
import { Sheet } from "./sheet";
import { LoadingRegion, Skeleton } from "./skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./table";
import { TabPanel, Tabs } from "./tabs";
import { Toolbar } from "./toolbar";

const views = [
  { value: "combined", label: "Combined" },
  { value: "grid", label: "Grid" },
  { value: "floor", label: "Floor", disabled: true },
  { value: "list", label: "List" },
] as const;

function Segmented() {
  const [value, setValue] = useState<string>("combined");
  return (
    <SegmentedControl
      label="View"
      value={value}
      onValueChange={setValue}
      options={views}
    />
  );
}

describe("SegmentedControl / ViewSwitcher", () => {
  it("is a radiogroup with only the selected option in the tab order", () => {
    render(<Segmented />);
    expect(
      screen.getByRole("radiogroup", { name: "View" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Combined" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: "Combined" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getByRole("radio", { name: "Grid" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
  });

  it("arrow keys move and select, skipping disabled options and wrapping", async () => {
    const user = userEvent.setup();
    render(<Segmented />);
    screen.getByRole("radio", { name: "Combined" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Grid" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Combined" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.keyboard("{End}");
    expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("ViewSwitcher defaults its group name to View", () => {
    render(
      <ViewSwitcher value="grid" onValueChange={() => {}} options={views} />,
    );
    expect(
      screen.getByRole("radiogroup", { name: "View" }),
    ).toBeInTheDocument();
  });
});

describe("Tabs", () => {
  const items = [
    { value: "a", label: "Alpha" },
    { value: "b", label: "Beta" },
  ] as const;
  function Demo() {
    const [value, setValue] = useState<"a" | "b">("a");
    return (
      <>
        <Tabs
          idBase="t"
          label="Sections"
          value={value}
          onValueChange={setValue}
          items={items}
        />
        <TabPanel idBase="t" value="a" active={value === "a"}>
          panel-a
        </TabPanel>
        <TabPanel idBase="t" value="b" active={value === "b"}>
          panel-b
        </TabPanel>
      </>
    );
  }
  it("wires tab and panel ids and switches with the arrow keys", async () => {
    const user = userEvent.setup();
    render(<Demo />);
    const alpha = screen.getByRole("tab", { name: "Alpha" });
    expect(alpha).toHaveAttribute("aria-selected", "true");
    expect(alpha).toHaveAttribute("aria-controls", "t-panel-a");
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      "t-tab-a",
    );
    alpha.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Beta" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("panel-b")).toBeInTheDocument();
    expect(screen.queryByText("panel-a")).not.toBeInTheDocument();
  });
});

describe("Toolbar", () => {
  it("has an accessible name and arrow keys move between buttons but not inside text fields", async () => {
    const user = userEvent.setup();
    render(
      <Toolbar label="Filters">
        <button>One</button>
        <input aria-label="Search" />
        <button>Two</button>
      </Toolbar>,
    );
    expect(
      screen.getByRole("toolbar", { name: "Filters" }),
    ).toBeInTheDocument();
    screen.getByRole("button", { name: "One" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: "Two" })).toHaveFocus();
    screen.getByLabelText("Search").focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByLabelText("Search")).toHaveFocus();
  });
});

describe("Table", () => {
  it("renders a captioned table with column-scoped headers and tabular numbers", () => {
    render(
      <Table caption="Payments">
        <TableHeader>
          <tr>
            <TableHead>Name</TableHead>
            <TableHead align="right">Amount</TableHead>
          </tr>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Mia</TableCell>
            <TableCell align="right">$10.00</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    expect(screen.getByRole("table", { name: "Payments" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Name" })).toHaveAttribute(
      "scope",
      "col",
    );
    expect(screen.getByText("$10.00")).toHaveClass("tabular-nums");
  });
});

describe("Popover", () => {
  it("toggles, closes on Escape and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    render(
      <Popover label="Columns" triggerContent="Columns">
        <button>Inside</button>
      </Popover>,
    );
    const trigger = screen.getByRole("button", { name: "Columns" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog", { name: "Columns" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Inside" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("closes on a press outside", async () => {
    const user = userEvent.setup();
    render(
      <>
        <button>Outside</button>
        <Popover label="Filter" triggerContent="Filter">
          content
        </Popover>
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Filter" }));
    expect(screen.getByText("content")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByText("content")).not.toBeInTheDocument();
  });
});

describe("Menu", () => {
  it("opens with ArrowDown, focuses the first enabled item, navigates, selects and restores focus", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(
      <Menu
        label="Row actions"
        triggerContent="⋯"
        items={[
          { id: "edit", label: "Edit", onSelect: onEdit },
          {
            id: "locked",
            label: "Void",
            onSelect: vi.fn(),
            disabled: true,
            disabledReason: "Period is locked",
          },
          { id: "del", label: "Delete", onSelect: onDelete, destructive: true },
        ]}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Row actions" });
    trigger.focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Edit" })).toHaveFocus();
    expect(screen.getByText("Period is locked")).toBeInTheDocument();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("Escape closes and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    render(
      <Menu
        label="More"
        triggerContent="⋯"
        items={[{ id: "a", label: "A", onSelect: vi.fn() }]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More" })).toHaveFocus();
  });
});

describe("Dialog additions", () => {
  it("focuses the requested element when it opens", () => {
    render(
      <Dialog open onClose={() => {}} title="Pick" initialFocus="[data-safe]">
        <button>First</button>
        <button data-safe>Safe</button>
      </Dialog>,
    );
    expect(screen.getByRole("button", { name: "Safe" })).toHaveFocus();
  });

  it("ignores Escape, the backdrop and Close while busy", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { container } = render(
      <Dialog open onClose={onClose} title="Saving" busy>
        body
      </Dialog>,
    );
    const dialog = container.querySelector("dialog")!;
    expect(dialog).toHaveAttribute("aria-busy", "true");
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    await user.click(dialog);
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("still closes on Escape when not busy", () => {
    const onClose = vi.fn();
    const { container } = render(
      <Dialog open onClose={onClose} title="Idle">
        body
      </Dialog>,
    );
    container
      .querySelector("dialog")!
      .dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("Sheet", () => {
  it("renders a labelled modal drawer and bottom sheet and honours busy", async () => {
    const onClose = vi.fn();
    const { container, rerender } = render(
      <Sheet open onClose={onClose} title="Details" side="right">
        content
      </Sheet>,
    );
    expect(container.querySelector("dialog")).toHaveAttribute(
      "data-side",
      "right",
    );
    expect(screen.getByRole("dialog", { name: "Details" })).toBeInTheDocument();
    rerender(
      <Sheet open onClose={onClose} title="Details" side="bottom" busy>
        content
      </Sheet>,
    );
    expect(container.querySelector("dialog")).toHaveAttribute(
      "data-side",
      "bottom",
    );
    container
      .querySelector("dialog")!
      .dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("ConfirmDialog", () => {
  it("lands on Cancel, runs onConfirm then closes, and blocks double confirm while pending", async () => {
    const user = userEvent.setup();
    let resolve!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        onClose={onClose}
        title="Void entry?"
        confirmLabel="Void"
        tone="destructive"
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Void" }));
    await user.click(screen.getByRole("button", { name: "Working…" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    resolve();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("stays open and announces the error when onConfirm rejects", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        onClose={onClose}
        title="Delete?"
        onConfirm={() => Promise.reject(new Error("Locked period"))}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Locked period");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
  });

  it("Cancel closes without confirming", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        onClose={onClose}
        title="Sure?"
        onConfirm={onConfirm}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("Loading, empty and error states", () => {
  it("LoadingRegion announces once and hides the decorative skeletons", () => {
    render(
      <LoadingRegion label="Loading attendance">
        <Skeleton className="h-4" />
      </LoadingRegion>,
    );
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(within(region).getByText("Loading attendance")).toHaveClass(
      "sr-only",
    );
  });

  it("EmptyState shows the title, reason and action", () => {
    render(
      <EmptyState
        title="No tasks"
        description="Nothing is due today."
        action={<button>New task</button>}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "No tasks" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Nothing is due today.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New task" }),
    ).toBeInTheDocument();
  });

  it("ErrorState is an alert with a bounded retry", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <ErrorState
        description="The workspace did not load."
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The workspace did not load.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("NumericKeypad", () => {
  it("writes digits and backspace through callbacks only, with the sign-in labels", async () => {
    const user = userEvent.setup();
    const onDigit = vi.fn();
    const onBackspace = vi.fn();
    render(
      <form>
        <NumericKeypad
          onDigit={onDigit}
          onBackspace={onBackspace}
          disabled={false}
        />
      </form>,
    );
    await user.click(screen.getByRole("button", { name: "Digit 7" }));
    await user.click(screen.getByRole("button", { name: "Digit 0" }));
    await user.click(screen.getByRole("button", { name: "Backspace" }));
    expect(onDigit.mock.calls).toEqual([["7"], ["0"]]);
    expect(onBackspace).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Enter" })).toHaveAttribute(
      "type",
      "submit",
    );
  });

  it("the clear layout swaps Enter for Clear and every key is disabled while pending", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    const { rerender } = render(
      <NumericKeypad
        onDigit={() => {}}
        onBackspace={() => {}}
        onClear={onClear}
        leftKey="clear"
        disabled={false}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Enter" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(onClear).toHaveBeenCalledTimes(1);
    rerender(
      <NumericKeypad
        onDigit={() => {}}
        onBackspace={() => {}}
        onClear={onClear}
        leftKey="clear"
        disabled
      />,
    );
    for (const button of screen.getAllByRole("button"))
      expect(button).toBeDisabled();
  });

  it("is hidden only for a mouse on a wide screen unless told to always show", () => {
    const { container, rerender } = render(
      <NumericKeypad
        onDigit={() => {}}
        onBackspace={() => {}}
        disabled={false}
      />,
    );
    expect(container.firstElementChild!.className).toContain("pointer:fine");
    rerender(
      <NumericKeypad
        onDigit={() => {}}
        onBackspace={() => {}}
        disabled={false}
        hideOnFinePointer={false}
      />,
    );
    expect(container.firstElementChild!.className).not.toContain(
      "pointer:fine",
    );
  });
});
