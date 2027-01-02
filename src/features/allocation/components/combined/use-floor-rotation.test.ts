import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import {
  floorRotationKey,
  parseFloorRotation,
  useFloorRotation,
} from "./use-floor-rotation";

beforeEach(() => window.localStorage.clear());

describe("useFloorRotation", () => {
  it("defaults to auto and remembers the turn per location", () => {
    const a = renderHook(() => useFloorRotation("loc-a"));
    expect(a.result.current[0]).toBe("auto");
    act(() => a.result.current[1](90));
    expect(a.result.current[0]).toBe(90);
    expect(window.localStorage.getItem(floorRotationKey("loc-a"))).toBe("90");
    // another location is unaffected
    const b = renderHook(() => useFloorRotation("loc-b"));
    expect(b.result.current[0]).toBe("auto");
    // a fresh mount of the first location restores the preference
    expect(renderHook(() => useFloorRotation("loc-a")).result.current[0]).toBe(
      90,
    );
  });

  it("ignores garbage values", () => {
    expect(parseFloorRotation("45")).toBeNull();
    expect(parseFloorRotation(null)).toBeNull();
    expect(parseFloorRotation("0")).toBe(0);
  });
});
