import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VerifyingLocationNotice } from "./verifying-location-notice";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("VerifyingLocationNotice (V2.0.15 C3)", () => {
  it("offers a soft reload at once and a hard reload only after the wait is exceeded", async () => {
    render(<VerifyingLocationNotice onReload={() => {}} />);
    expect(screen.getByText("Loading verified location…")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reload location" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reload page" })).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(13_000);
    });
    expect(
      screen.getByText("This is taking longer than expected."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reload page" }),
    ).toBeInTheDocument();
  });
});
