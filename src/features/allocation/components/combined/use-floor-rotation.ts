"use client";

import { useCallback, useSyncExternalStore } from "react";

import type { FloorRotation } from "@/features/allocation/domain/floor-geometry";

/**
 * The Floor plan's display turn ("Turn" button), remembered per browser AND
 * location, with a session fallback when storage is blocked. Display only:
 * saved table coordinates are never touched. Default is "auto".
 */
const KEY_PREFIX = "lineup.allocation.floor-rotation";
const CHANGE_EVENT = "lineup-floor-rotation-change";
const sessionFallback = new Map<string, FloorRotation>();

export function floorRotationKey(scope: string) {
  return `${KEY_PREFIX}.${scope}`;
}

export function parseFloorRotation(raw: string | null): FloorRotation | null {
  if (raw === "0") return 0;
  if (raw === "90") return 90;
  if (raw === "auto") return "auto";
  return null;
}

export function readFloorRotation(scope: string): FloorRotation {
  const key = floorRotationKey(scope);
  const fallback = sessionFallback.get(key);
  if (fallback !== undefined) return fallback;
  if (typeof window === "undefined") return "auto";
  try {
    return parseFloorRotation(window.localStorage.getItem(key)) ?? "auto";
  } catch {
    return "auto";
  }
}

function subscribe(onChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export function useFloorRotation(
  scope: string,
): [FloorRotation, (rotation: FloorRotation) => void] {
  const rotation = useSyncExternalStore(
    subscribe,
    () => readFloorRotation(scope),
    () => "auto" as FloorRotation,
  );
  const setRotation = useCallback(
    (next: FloorRotation) => {
      const key = floorRotationKey(scope);
      try {
        window.localStorage.setItem(key, String(next));
        sessionFallback.delete(key);
      } catch {
        sessionFallback.set(key, next);
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [scope],
  );
  return [rotation, setRotation];
}
