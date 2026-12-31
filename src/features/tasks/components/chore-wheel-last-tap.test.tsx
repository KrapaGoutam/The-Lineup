import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChoreCommand } from "../domain/chore-commands";
import { applyChoreCommand, emptyChoreState } from "../domain/chore-engine";
import type { ChoreController } from "../hooks/use-chore-controller";
import { TEAM } from "../domain/task-test-helpers";
import { ChoreWheelView, LAST_TAP_HOLD_MS } from "./chore-wheel-view";

// Last-tap guard: right after the completing tick the matrix is held back for a moment,
// so a second tap aimed at the finished run cannot land on the fresh run's first cell.

const viewer = { profileId: "mona", name: "Mona", isManager: true };

function board() {
  let state = emptyChoreState();
  const ctx = {
    viewer,
    team: TEAM,
    organizationId: "org",
    locationId: "loc",
    now: new Date("2026-11-10T18:00:00Z"),
    timeZone: "America/Chicago",
  };
  const run = (command: ChoreCommand) => {
    const r = applyChoreCommand(state, command, ctx);
    if (!r.ok) throw new Error(r.error);
    state = r.value;
  };
  run({
    type: "boardSave",
    boardId: null,
    name: "Prep",
    description: null,
    staffAccess: "own_column",
    managerOverride: true,
    defaultMode: "all_columns",
    recurrenceIntent: "continuous",
    resetIntent: "automatic_after_completion",
    expectedVersion: null,
  });
  const boardId = state.boards[0].id;
  run({
    type: "columnSave",
    boardId,
    columnId: null,
    label: "Ann",
    profileId: "ann",
  });
  run({
    type: "rowSave",
    boardId,
    rowId: null,
    title: "Bucket 1",
    instructions: null,
    required: true,
    mode: "all_columns",
    columnIds: [],
  });
  return state.boards[0];
}

function controller(setCell: ChoreController["setCell"]): ChoreController {
  return {
    snapshot: { boards: [board()] },
    loading: false,
    loadError: null,
    viewer,
    pendingCells: new Set(),
    ensureLoaded: () => {},
    run: vi.fn(),
    setCell,
    refresh: async () => {},
    loadHistory: vi.fn(),
    loadRunDetail: vi.fn(),
  } as unknown as ChoreController;
}

describe("Chore Wheel last-tap guard", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it("holds the matrix back briefly after a completing tick, then restores it", async () => {
    const setCell = vi.fn(async () => ({
      ok: true,
      outcome: "checked_closed",
    }));
    render(<ChoreWheelView controller={controller(setCell as never)} />);
    const cell = screen.getAllByRole("checkbox")[0]!;
    await act(async () => {
      cell.click();
    });
    expect(setCell).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("chore-run-complete-hold")).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    await act(async () => {
      vi.advanceTimersByTime(LAST_TAP_HOLD_MS + 50);
    });
    expect(screen.queryByTestId("chore-run-complete-hold")).toBeNull();
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
  });

  it("an ordinary tick does not hold the matrix", async () => {
    const setCell = vi.fn(async () => ({ ok: true, outcome: "checked" }));
    render(<ChoreWheelView controller={controller(setCell as never)} />);
    await act(async () => {
      screen.getAllByRole("checkbox")[0]!.click();
    });
    expect(screen.queryByTestId("chore-run-complete-hold")).toBeNull();
  });
});
