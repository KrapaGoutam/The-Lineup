import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const actions = vi.hoisted(() => ({
  setActiveContextAction: vi.fn(),
  clearActiveContextAction: vi.fn(),
}));
const signOut = vi.hoisted(() => ({ requestSignOut: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/context/actions/context-actions", () => actions);
vi.mock("@/lib/client-sign-out", () => signOut);
vi.mock("@/features/context/components/context-sync-channel", () => ({
  publishContextEvent: vi.fn(),
}));

import {
  ContextUnavailableNotice,
  SWITCH_STALL_MS,
} from "./context-unavailable-notice";

const CONTEXTS = [
  {
    organizationId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    organizationSlug: "the-monks",
    organizationName: "The Monk's",
    locationId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    locationName: "Webster",
    timeZone: "America/Chicago",
  },
  {
    organizationId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    organizationSlug: "liquor-tap",
    organizationName: "Liquor Tap",
    locationId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    locationName: "Main",
    timeZone: "America/Chicago",
  },
];

function renderPicker() {
  render(
    <ContextUnavailableNotice
      status="selection_required"
      availableContexts={CONTEXTS}
    />,
  );
}

beforeEach(() => {
  router.push.mockClear();
  router.refresh.mockClear();
  actions.setActiveContextAction.mockReset();
  signOut.requestSignOut.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("multi-workspace picker recovery (V2.0.16 4F)", () => {
  it("marks organizations with the verified Monk's crest or initials", () => {
    renderPicker();
    const marks = document.querySelectorAll("[data-org-mark]");
    expect([...marks].map((m) => m.getAttribute("data-org-mark"))).toEqual([
      "monks",
      "initials",
    ]);
  });

  it("an expired session (refused switch) shows the error AND a way to reload or sign in again, with the picker still usable", async () => {
    actions.setActiveContextAction.mockResolvedValue({
      ok: false,
      code: "unauthenticated",
    });
    renderPicker();
    await userEvent.click(screen.getByRole("button", { name: /Webster/ }));
    expect(await screen.findByTestId("picker-recovery")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your session has expired.",
    );
    expect(screen.getByTestId("picker-recovery")).toHaveTextContent(
      "needs a signed-in session",
    );
    // Not frozen: the other location can be chosen again.
    expect(screen.getByRole("button", { name: /Main/ })).toBeEnabled();
    signOut.requestSignOut.mockResolvedValue(undefined);
    await userEvent.click(screen.getByTestId("picker-sign-in-again"));
    await waitFor(() => expect(signOut.requestSignOut).toHaveBeenCalled());
  });

  it("a switch that never settles reveals bounded recovery actions after the stall window", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    actions.setActiveContextAction.mockReturnValue(new Promise(() => {}));
    renderPicker();
    await act(async () => {
      screen.getByRole("button", { name: /Webster/ }).click();
    });
    expect(screen.queryByTestId("picker-recovery")).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SWITCH_STALL_MS + 100);
    });
    expect(screen.getByTestId("picker-recovery")).toHaveTextContent(
      "taking longer than expected",
    );
    await act(async () => {
      screen.getByRole("button", { name: "Reload locations" }).click();
    });
    expect(router.refresh).toHaveBeenCalled();
  });
});
