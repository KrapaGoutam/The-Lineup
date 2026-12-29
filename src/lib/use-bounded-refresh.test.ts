// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { useBoundedRefresh } from "./use-bounded-refresh";

describe("useBoundedRefresh (V2.0.15 F-01)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("starts idle and calls router.refresh once per click", () => {
    const { result } = renderHook(() => useBoundedRefresh(1000));
    expect(result.current).toMatchObject({ pending: false, timedOut: false });
    act(() => result.current.refresh());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("settles to idle when the refresh returns", () => {
    const { result } = renderHook(() => useBoundedRefresh(1000));
    act(() => result.current.refresh());
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.timedOut).toBe(false);
  });
});
