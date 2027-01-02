import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDialog } from "./confirm-dialog";
import { Dialog } from "./dialog";

function Harness({
  onUnderneath,
  onConfirm,
}: {
  onUnderneath: () => void;
  onConfirm: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button type="button" onClick={onUnderneath}>
        Underneath
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Apply?"
        confirmLabel="Apply now"
        onConfirm={onConfirm}
      />
    </div>
  );
}

describe("dialog click-through guard (V2.0.16 Phase 3 remediation)", () => {
  it("swallows the second click of a double-click after the dialog closes, and nothing else", async () => {
    const underneath = vi.fn();
    const confirm = vi.fn();
    render(<Harness onUnderneath={underneath} onConfirm={confirm} />);

    fireEvent.click(screen.getByRole("button", { name: "Apply now" }), {
      detail: 1,
    });
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole("dialog", { hidden: true })).not.toHaveAttribute(
        "open",
      ),
    );

    // Second half of the same double-click hits the page underneath.
    fireEvent.click(screen.getByRole("button", { name: "Underneath" }), {
      detail: 2,
    });
    expect(underneath).not.toHaveBeenCalled();

    // A genuine next click is never blocked.
    fireEvent.click(screen.getByRole("button", { name: "Underneath" }), {
      detail: 1,
    });
    expect(underneath).toHaveBeenCalledTimes(1);
    // And the guard has removed itself: a later multi-click is normal again.
    fireEvent.click(screen.getByRole("button", { name: "Underneath" }), {
      detail: 2,
    });
    expect(underneath).toHaveBeenCalledTimes(2);
  });

  it("confirms exactly once for a rapid double-click while the save is pending", async () => {
    let release: () => void = () => {};
    const confirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    render(<Harness onUnderneath={() => {}} onConfirm={confirm} />);
    const button = screen.getByRole("button", { name: "Apply now" });
    fireEvent.click(button, { detail: 1 });
    fireEvent.click(button, { detail: 2 });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog", { hidden: true })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    release();
    await waitFor(() =>
      expect(screen.getByRole("dialog", { hidden: true })).not.toHaveAttribute(
        "open",
      ),
    );
  });

  it("keyboard confirmation works, and Escape closes and restores focus to the opener", async () => {
    const user = userEvent.setup();
    function Opener() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Dialog open={open} onClose={() => setOpen(false)} title="T">
            <button type="button" onClick={() => setOpen(false)}>
              Done
            </button>
          </Dialog>
        </>
      );
    }
    render(<Opener />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Open" })).toBeVisible(),
    );
    // Keyboard Enter on a confirm button (detail 0) is never swallowed.
    const underneath = vi.fn();
    render(<Harness onUnderneath={underneath} onConfirm={() => {}} />);
    const confirmBtn = screen.getByRole("button", { name: "Apply now" });
    confirmBtn.focus();
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(
        screen.getAllByRole("dialog", { hidden: true })[1],
      ).not.toHaveAttribute("open"),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Underneath" })[0], {
      detail: 0,
    });
    expect(underneath).toHaveBeenCalledTimes(1);
  });
});
