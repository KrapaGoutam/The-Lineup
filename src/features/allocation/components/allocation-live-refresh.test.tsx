import { act, render, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { SignedInUser } from "@/components/login-screen";
import { team } from "@/lib/demo-data";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}));
const forDate = vi.fn();
vi.mock("@/features/allocation/actions/allocation-actions", () => ({
  executeBoardActionRemote: vi.fn(),
  getAllocationContextForDateAction: (...a: unknown[]) => forDate(...a),
  redoBoardAction: vi.fn(),
  undoBoardAction: vi.fn(),
}));
let invalidate: () => void = () => undefined;
vi.mock("@/features/allocation/hooks/use-board-realtime", () => ({
  useBoardRealtime: (o: { onInvalidate: () => void }) => {
    invalidate = o.onInvalidate;
  },
}));

import { AllocationWorkspace } from "@/features/allocation/components/allocation-workspace";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});

const owner: SignedInUser = {
  profileId: "owner",
  name: "Owner",
  role: "owner",
  designation: "owner",
  organizationId: "org",
};
const board = { columns: [], rounds: [], nextRoundNumber: 1 };
const context = (over: Record<string, unknown> = {}) =>
  ({
    locationId: "loc",
    timeZone: "UTC",
    serviceSessionId: null,
    team: [],
    board,
    crossEditLog: [],
    recentActivity: [],
    eventCount: 0,
    canUndo: false,
    canRedo: false,
    serviceDate: "2026-12-29",
    isHistorical: false,
    clockedInProfileIds: [],
    physicalTables: [],
    registeredTables: [],
    claimDivergences: [],
    physicalTablesQueryFailed: false,
    boardLoadError: null,
    ...over,
  }) as never;

function mount() {
  return render(
    <AllocationWorkspace
      user={owner}
      team={team}
      boardLocked={false}
      onReopenTips={vi.fn()}
      tipsAuditLog={[]}
      demoMode={false}
      restaurantSlug="the-monks"
      initialContext={context()}
      onSessionInvalid={vi.fn()}
    />,
  );
}

describe("Allocation live refresh (V2.0.15 F-04)", () => {
  beforeEach(() => {
    refresh.mockClear();
    forDate.mockReset();
  });

  it("a Realtime invalidation reads only the allocation context, not the whole page", async () => {
    forDate.mockResolvedValue({ ok: true, data: context({ eventCount: 3 }) });
    mount();
    act(() => invalidate());
    await waitFor(() => expect(forDate).toHaveBeenCalledTimes(1));
    expect(forDate).toHaveBeenCalledWith(
      expect.objectContaining({
        restaurantSlug: "the-monks",
        serviceDate: "2026-12-29",
      }),
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a burst of invalidations is coalesced into one in-flight read plus one follow-up", async () => {
    let release: (v: unknown) => void = () => undefined;
    forDate.mockImplementationOnce(() => new Promise((r) => (release = r)));
    forDate.mockResolvedValue({ ok: true, data: context() });
    mount();
    act(() => {
      invalidate();
      invalidate();
      invalidate();
    });
    expect(forDate).toHaveBeenCalledTimes(1);
    await act(async () => release({ ok: true, data: context() }));
    await waitFor(() => expect(forDate).toHaveBeenCalledTimes(2));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("falls back to the full refresh when the read fails, is stale, or the day rolled over", async () => {
    forDate.mockResolvedValueOnce({
      ok: false,
      error: "x",
      contextStale: true,
    });
    mount();
    act(() => invalidate());
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    forDate.mockResolvedValueOnce({
      ok: true,
      data: context({ isHistorical: true }),
    });
    act(() => invalidate());
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    forDate.mockRejectedValueOnce(new Error("network"));
    act(() => invalidate());
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(3));
  });
});
