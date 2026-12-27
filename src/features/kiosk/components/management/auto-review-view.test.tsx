import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  kioskAutoReviewReadAction: vi.fn(),
  kioskAutoReviewResolveAction: vi.fn(),
}));
vi.mock("../../actions/kiosk-management-auto-actions", () => actions);

import { AutoReviewView } from "./auto-review-view";

const item = (over: Record<string, unknown> = {}) => ({
  id: 7,
  sessionId: "11111111-1111-4111-8111-111111111111",
  profileId: "22222222-2222-4222-8222-222222222222",
  name: "Alice Cook",
  serviceDate: "2026-12-10",
  outcome: "closed",
  reason: null,
  reviewState: "open",
  deadlineAt: "2026-12-11T05:59:00Z",
  processedAt: "2026-12-11T06:03:00Z",
  recordedClockOutAt: "2026-12-11T04:30:00Z",
  fallback: "22:30",
  deadline: "23:59",
  resolvedAt: null,
  resolvedBy: null,
  resolutionNote: null,
  correctedClockOutAt: null,
  sessionStatus: "auto_clocked_out",
  sessionVersion: 3,
  clockInAt: "2026-12-10T21:00:00Z",
  clockOutAt: "2026-12-11T04:30:00Z",
  payrollFrozen: false,
  ...over,
});

const list = (items: unknown[], openCount = items.length) => ({
  ok: true,
  data: {
    available: true,
    authority: "manager",
    locationId: "33333333-3333-4333-8333-333333333333",
    timeZone: "America/Chicago",
    openCount,
    items,
  },
});

function renderView() {
  const onExpired = vi.fn();
  render(<AutoReviewView onExpired={onExpired} onOpenAttendance={vi.fn()} />);
  return { onExpired };
}

beforeEach(() => {
  vi.clearAllMocks();
  actions.kioskAutoReviewResolveAction.mockResolvedValue({
    ok: true,
    data: { itemId: 7, reviewState: "confirmed" },
  });
});

describe("AutoReviewView", () => {
  it("explains that an automatic close is not payroll-trusted yet", async () => {
    actions.kioskAutoReviewReadAction.mockResolvedValue(list([item()]));
    renderView();
    expect(await screen.findByText("Alice Cook")).toBeInTheDocument();
    expect(
      screen.getByText(/Not counted for payroll until/),
    ).toBeInTheDocument();
    expect(screen.getByText("Needs review")).toBeInTheDocument();
  });

  it("confirms with the record version the screen was showing", async () => {
    actions.kioskAutoReviewReadAction.mockResolvedValue(list([item()]));
    renderView();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Confirm clock-out for Alice Cook 2026-12-10",
      }),
    );
    await waitFor(() =>
      expect(actions.kioskAutoReviewResolveAction).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "confirm",
          itemId: 7,
          expectedVersion: 3,
        }),
      ),
    );
    const key = actions.kioskAutoReviewResolveAction.mock.calls[0][0].key;
    expect(key).toMatch(/^autoreview-/);
    expect(await screen.findByText(/was confirmed/)).toBeInTheDocument();
  });

  it("disables confirm and correct when a payroll period exists", async () => {
    actions.kioskAutoReviewReadAction.mockResolvedValue(
      list([item({ payrollFrozen: true })]),
    );
    renderView();
    expect(
      await screen.findByRole("button", { name: /Confirm clock-out for/ }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Correct clock-out time for/ }),
    ).toBeDisabled();
    expect(
      screen.getByText(/payroll period already exists/),
    ).toBeInTheDocument();
  });

  it("shows exceptions with the reason and offers Attendance, not Confirm", async () => {
    actions.kioskAutoReviewReadAction.mockResolvedValue(
      list([
        item({
          outcome: "exception",
          reason: "OPEN_BREAK",
          recordedClockOutAt: null,
          clockOutAt: null,
          sessionStatus: "on_break",
        }),
      ]),
    );
    renderView();
    expect(await screen.findByText(/still on a break/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Confirm clock-out/ }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Open Attendance" }),
    ).toBeInTheDocument();
  });

  it("a correction needs a reason and sends an instant, not a wall time", async () => {
    actions.kioskAutoReviewReadAction.mockResolvedValue(list([item()]));
    renderView();
    await userEvent.click(
      await screen.findByRole("button", { name: /Correct clock-out time for/ }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Save correction" }),
    );
    expect(actions.kioskAutoReviewResolveAction).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Reason/), "Left at 10:15");
    await userEvent.click(
      screen.getByRole("button", { name: "Save correction" }),
    );
    await waitFor(() =>
      expect(actions.kioskAutoReviewResolveAction).toHaveBeenCalled(),
    );
    const call = actions.kioskAutoReviewResolveAction.mock.calls[0][0];
    expect(call.action).toBe("correct");
    expect(call.clockOutAt).toMatch(/Z$/);
    expect(call.reason).toBe("Left at 10:15");
  });

  it("a stale record reloads the list and explains why", async () => {
    actions.kioskAutoReviewReadAction.mockResolvedValue(list([item()]));
    actions.kioskAutoReviewResolveAction.mockResolvedValueOnce({
      ok: false,
      error: "This changed since you opened it. Reload and review it again.",
      code: "stale",
    });
    renderView();
    await userEvent.click(
      await screen.findByRole("button", { name: /Confirm clock-out for/ }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(/changed/);
    await waitFor(() =>
      expect(
        actions.kioskAutoReviewReadAction.mock.calls.length,
      ).toBeGreaterThan(1),
    );
  });

  it("signs out of management when the session has expired", async () => {
    actions.kioskAutoReviewReadAction.mockResolvedValue({
      ok: false,
      error: "expired",
      code: "session_expired",
    });
    const { onExpired } = renderView();
    await waitFor(() => expect(onExpired).toHaveBeenCalled());
  });

  it("shows a turned-off workspace instead of an empty inbox", async () => {
    actions.kioskAutoReviewReadAction.mockResolvedValue({
      ok: true,
      data: { available: false, reason: "not_internal", authority: "owner" },
    });
    renderView();
    expect(
      await screen.findByText(/attendance is not turned on/i),
    ).toBeInTheDocument();
  });

  it("switches to resolved history", async () => {
    actions.kioskAutoReviewReadAction.mockResolvedValue(list([]));
    renderView();
    await screen.findByText(/Nothing needs review/);
    await userEvent.click(screen.getByRole("button", { name: "Resolved" }));
    await waitFor(() =>
      expect(actions.kioskAutoReviewReadAction).toHaveBeenCalledWith(
        expect.objectContaining({ state: "resolved", interactive: true }),
      ),
    );
  });
});
