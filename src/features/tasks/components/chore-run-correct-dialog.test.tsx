import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ChoreCommand } from "../domain/chore-commands";
import type { ChoreBoardView } from "../domain/chore-types";
import { ChoreRunCorrectDialog } from "./chore-run-correct-dialog";
import { NextRunNote } from "./chore-settings-parts";

const column = (id: string, label: string) => ({
  id,
  label,
  profileId: null,
  sortOrder: 10,
  isActive: true,
  archived: false,
});
const board: ChoreBoardView = {
  id: "b1",
  organizationId: "o",
  locationId: "l",
  name: "Prep",
  description: null,
  isActive: true,
  archived: false,
  sortOrder: 10,
  staffAccess: "own_column",
  managerOverride: false,
  defaultMode: "all_columns",
  recurrenceIntent: "continuous",
  resetIntent: "manual_restart",
  version: 1,
  cycle: {
    id: "c1",
    sequence: 3,
    openedAt: "2027-01-02T10:00:00Z",
    businessDate: "2027-01-02",
    openedBySystem: false,
  },
  columns: [column("x1", "Ann"), column("x2", "Bea")],
  rows: [
    {
      id: "r1",
      title: "Lassi",
      instructions: null,
      isRequired: true,
      mode: "all_columns",
      selectedColumnIds: [],
      sortOrder: 10,
      isActive: true,
      archived: false,
    },
  ],
  completions: [
    {
      rowId: "r1",
      columnId: "x1",
      completedBy: "p1",
      completedByName: "Ann",
      completedAt: "2027-01-02T11:00:00Z",
      enteredAs: "self",
    },
  ],
  assignments: [],
};

describe("ChoreRunCorrectDialog (E3)", () => {
  it("needs a reason, then sends the run it was looking at and a request key", async () => {
    const run = vi.fn(async (command: ChoreCommand) => ({
      command,
      ok: true as const,
      outcome: "corrected",
    }));
    render(
      <ChoreRunCorrectDialog board={board} run={run} onClose={() => {}} />,
    );
    const confirm = screen.getByTestId("chore-correct-confirm");
    // Ann's cell is done: the action offered is the reverse, and it is disabled without a reason.
    expect(confirm).toHaveTextContent("Mark not done");
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByTestId("chore-correct-reason"), {
      target: { value: "Ticked the wrong bucket" },
    });
    expect(confirm).toBeEnabled();
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(run).toHaveBeenCalledTimes(1);
    const sent = run.mock.calls[0]![0];
    expect(sent).toMatchObject({
      type: "runCorrect",
      boardId: "b1",
      cycleId: "c1",
      rowId: "r1",
      columnId: "x1",
      done: false,
      reason: "Ticked the wrong bucket",
    });
    expect(typeof (sent as { requestKey?: string }).requestKey).toBe("string");
    expect(screen.getByTestId("chore-correct-done")).toHaveTextContent(
      "Lassi is now marked not done for Ann.",
    );
  });

  it("shows the server's refusal and keeps the dialog", async () => {
    const run = vi.fn(async () => ({
      ok: false as const,
      error: "This run has already ended. Reload to see the current run.",
    }));
    render(
      <ChoreRunCorrectDialog board={board} run={run} onClose={() => {}} />,
    );
    fireEvent.change(screen.getByTestId("chore-correct-reason"), {
      target: { value: "stale view" },
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId("chore-correct-confirm"));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("already ended");
  });
});

describe("NextRunNote (E1)", () => {
  it("says edits apply from the next run and how many are waiting", () => {
    const withPending: ChoreBoardView = {
      ...board,
      run: {
        rows: [],
        columns: [],
        pending: { added: 1, retiring: 1, changed: 0 },
      },
    };
    const { rerender } = render(<NextRunNote board={board} />);
    expect(screen.getByTestId("chore-next-run-note")).toHaveTextContent(
      "Changes apply from the next run.",
    );
    rerender(<NextRunNote board={withPending} />);
    expect(screen.getByTestId("chore-next-run-note")).toHaveTextContent(
      "2 changes are waiting",
    );
    rerender(<NextRunNote board={{ ...board, cycle: null }} />);
    expect(screen.queryByTestId("chore-next-run-note")).toBeNull();
  });
});
