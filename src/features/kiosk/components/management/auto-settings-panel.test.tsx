import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  kioskAutoPreviewAction: vi.fn(),
  kioskAutoSettingsReadAction: vi.fn(),
  kioskAutoSettingsWriteAction: vi.fn(),
}));
vi.mock("../../actions/kiosk-management-auto-actions", () => actions);

import { AutoSettingsPanel } from "./auto-settings-panel";

const days = (
  over: Record<number, { fallback: string | null; deadline: string }> = {},
) =>
  [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    ...{ fallback: null, deadline: "23:59" },
    ...over[weekday],
  }));

const settings = (over: Record<string, unknown> = {}) => ({
  ok: true,
  data: {
    available: true,
    reason: null,
    locationId: "33333333-3333-4333-8333-333333333333",
    timeZone: "America/Chicago",
    today: "2026-12-10",
    enabled: false,
    enabledAt: null,
    revision: 2,
    schedule: days({ 1: { fallback: "22:30", deadline: "23:59" } }),
    globalEnabled: false,
    jobRegistered: false,
    openReviewCount: 0,
    ...over,
  },
});

function renderPanel() {
  const onExpired = vi.fn();
  render(<AutoSettingsPanel onExpired={onExpired} hydrated />);
  return { onExpired };
}

beforeEach(() => {
  vi.clearAllMocks();
  actions.kioskAutoSettingsReadAction.mockResolvedValue(settings());
  actions.kioskAutoSettingsWriteAction.mockResolvedValue({
    ok: true,
    data: { revision: 3, enabled: true, scheduleChanged: false },
  });
});

describe("AutoSettingsPanel", () => {
  it("labels the two times distinctly and says the service is not running", async () => {
    renderPanel();
    expect(
      await screen.findByRole("heading", { name: "Automatic clock-out" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Recorded as clock-out")).toBeInTheDocument();
    expect(screen.getByText("Checked at")).toBeInTheDocument();
    expect(screen.getByText(/service is not running yet/)).toBeInTheDocument();
    expect(screen.getByLabelText("Monday recorded clock-out time")).toHaveValue(
      "22:30",
    );
    expect(screen.getByLabelText("Monday check time")).toHaveValue("23:59");
    expect(screen.getAllByText("No automatic clock-out").length).toBe(6);
  });

  it("shows only an explanation to anyone but the owner", async () => {
    actions.kioskAutoSettingsReadAction.mockResolvedValue({
      ok: true,
      data: { forbidden: true },
    });
    renderPanel();
    expect(
      await screen.findByText(/Only the owner can change/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("cannot save until something changes, and cannot enable with no time recorded", async () => {
    actions.kioskAutoSettingsReadAction.mockResolvedValue(
      settings({ schedule: days() }),
    );
    renderPanel();
    const save = await screen.findByRole("button", { name: "Save settings" });
    expect(save).toBeDisabled();
    await userEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least one day/);
    expect(save).toBeDisabled();
    await userEvent.type(
      screen.getByLabelText("Friday recorded clock-out time"),
      "2200",
    );
    expect(save).toBeEnabled();
  });

  it("blocks a recorded time later than the check time with an inline error", async () => {
    renderPanel();
    const fallback = await screen.findByLabelText(
      "Tuesday recorded clock-out time",
    );
    const deadline = screen.getByLabelText("Tuesday check time");
    await userEvent.type(fallback, "2330");
    await userEvent.clear(deadline);
    await userEvent.type(deadline, "2300");
    expect(
      screen.getByText(
        "The recorded time cannot be later than the check time.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save settings" }),
    ).toBeDisabled();
  });

  it("copies one day's two times to the chosen days without saving", async () => {
    renderPanel();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Copy Monday times to other days",
      }),
    );
    const group = screen.getByRole("group", { name: /Copy Monday/ });
    await userEvent.click(within(group).getByLabelText("Wednesday"));
    await userEvent.click(within(group).getByLabelText("Friday"));
    await userEvent.click(
      screen.getByRole("button", { name: "Apply to selected days" }),
    );
    expect(
      screen.getByLabelText("Wednesday recorded clock-out time"),
    ).toHaveValue("22:30");
    expect(screen.getByLabelText("Friday recorded clock-out time")).toHaveValue(
      "22:30",
    );
    expect(
      screen.getByLabelText("Tuesday recorded clock-out time"),
    ).toHaveValue("");
    expect(actions.kioskAutoSettingsWriteAction).not.toHaveBeenCalled();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("saves the enabled choice, the full schedule and the revision it loaded", async () => {
    renderPanel();
    await userEvent.click(await screen.findByRole("switch"));
    await userEvent.click(
      screen.getByRole("button", { name: "Save settings" }),
    );
    await waitFor(() =>
      expect(actions.kioskAutoSettingsWriteAction).toHaveBeenCalledWith({
        enabled: true,
        schedule: days({ 1: { fallback: "22:30", deadline: "23:59" } }),
        expectedRevision: 2,
      }),
    );
  });

  it("reloads on a stale revision and shows the message", async () => {
    actions.kioskAutoSettingsWriteAction.mockResolvedValue({
      ok: false,
      error:
        "These settings were changed by someone else. Reload and try again.",
      code: "stale",
    });
    renderPanel();
    await userEvent.click(await screen.findByRole("switch"));
    await userEvent.click(
      screen.getByRole("button", { name: "Save settings" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /changed by someone/,
    );
    await waitFor(() =>
      expect(actions.kioskAutoSettingsReadAction.mock.calls.length).toBe(2),
    );
  });

  it("previews as a labelled projection and requires saved changes first", async () => {
    actions.kioskAutoPreviewAction.mockResolvedValue({
      ok: true,
      data: {
        available: true,
        configured: true,
        enabled: false,
        now: "2026-12-10T20:00:00Z",
        rows: [
          {
            sessionId: "11111111-1111-4111-8111-111111111111",
            profileId: "22222222-2222-4222-8222-222222222222",
            name: "Bob Prep",
            serviceDate: "2026-12-09",
            status: "active",
            clockInAt: "2026-12-09T20:00:00Z",
            fallback: "22:30",
            deadline: "23:59",
            deadlineAt: "2026-12-10T05:59:00Z",
            proposedClockOutAt: "2026-12-10T04:30:00Z",
            due: true,
            verdict: "close",
            reason: null,
            alreadyRouted: null,
          },
        ],
      },
    });
    renderPanel();
    const button = await screen.findByRole("button", {
      name: "Preview what would happen now",
    });
    await userEvent.click(button);
    expect(
      await screen.findByText(/Projection — nothing was changed/),
    ).toBeInTheDocument();
    expect(screen.getByText("Would be closed")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch"));
    expect(button).toBeDisabled();
  });

  it("hands an expired management session back to the page", async () => {
    actions.kioskAutoSettingsReadAction.mockResolvedValue({
      ok: false,
      error: "expired",
      code: "session_expired",
    });
    const { onExpired } = renderPanel();
    await waitFor(() => expect(onExpired).toHaveBeenCalled());
  });
});
