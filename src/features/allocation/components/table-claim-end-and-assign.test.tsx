import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { RotationBoard } from "@/features/allocation/domain/rotation-board";

import { useTableClaim } from "./table-claim";

// Host Stand "End & assign" shortcut: the SAME single atomic assign the decision
// dialog sends, never an end followed by a separate assign.

const columns = [
  { id: "a", name: "Ann", position: 0, status: "active" as const },
  { id: "b", name: "Bea", position: 1, status: "active" as const },
];

function boardWith(
  cells: { columnId: string; tableLabel: string | null; status: string }[],
): RotationBoard {
  return {
    columns,
    rounds: [
      { id: "r1", sequence: 1, cells },
      { id: "r2", sequence: 2, cells: [] },
    ],
  } as unknown as RotationBoard;
}

function setup(board: RotationBoard) {
  const onAssign = vi.fn();
  const onTransfer = vi.fn();
  const onNotice = vi.fn();
  const hook = renderHook(() =>
    useTableClaim({ board, disabled: false, onAssign, onTransfer, onNotice }),
  );
  return { hook, onAssign, onTransfer, onNotice };
}

describe("endAndAssignNow", () => {
  it("a table held by one other server is ended and assigned in ONE atomic call", () => {
    const { hook, onAssign, onTransfer } = setup(
      boardWith([{ columnId: "a", tableLabel: "T1", status: "active" }]),
    );
    const outcome = hook.result.current.endAndAssignNow({
      label: "T1",
      columnId: "b",
      roundId: "r2",
    });
    expect(outcome).toBe("committed");
    expect(onAssign).toHaveBeenCalledTimes(1);
    expect(onAssign).toHaveBeenCalledWith({
      label: "T1",
      columnId: "b",
      roundId: "r2",
      confirmTransfer: true,
      endWholeAssignment: true,
      endPrevious: false,
    });
    expect(onTransfer).not.toHaveBeenCalled();
  });

  it("a combined holder is NOT ended silently: the existing decision is shown", () => {
    const { hook, onAssign } = setup(
      boardWith([{ columnId: "a", tableLabel: "T1 + T2", status: "active" }]),
    );
    expect(
      hook.result.current.endAndAssignNow({
        label: "T1",
        columnId: "b",
        roundId: "r2",
      }),
    ).toBe("presented");
    expect(onAssign).not.toHaveBeenCalled();
  });

  it("a free table is left to the normal assign", () => {
    const { hook, onAssign } = setup(boardWith([]));
    expect(
      hook.result.current.endAndAssignNow({
        label: "T5",
        columnId: "b",
        roundId: "r2",
      }),
    ).toBe("free");
    expect(onAssign).not.toHaveBeenCalled();
  });

  it("the asking server's own earlier table opens the existing repeat decision, not a write", () => {
    const { hook, onAssign } = setup(
      boardWith([{ columnId: "b", tableLabel: "T1", status: "active" }]),
    );
    expect(
      hook.result.current.endAndAssignNow({
        label: "T1",
        columnId: "b",
        roundId: "r2",
      }),
    ).toBe("presented");
    expect(onAssign).not.toHaveBeenCalled();
  });

  it("an ended table (history) is free again", () => {
    const { hook } = setup(
      boardWith([{ columnId: "a", tableLabel: "T1", status: "ended" }]),
    );
    expect(
      hook.result.current.endAndAssignNow({
        label: "T1",
        columnId: "b",
        roundId: "r2",
      }),
    ).toBe("free");
  });
});
