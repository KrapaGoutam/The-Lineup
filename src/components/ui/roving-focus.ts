import type { KeyboardEvent } from "react";

/**
 * V2.0.16 Phase 3: one keyboard-navigation helper for every composite widget
 * (toolbar, tabs, segmented control, menu). It implements the WAI-ARIA
 * "roving tabindex" arrow-key contract on whatever items match `itemSelector`
 * inside the event's `currentTarget`; callers own the tabindex values.
 *
 * Returns true when the key was handled (the caller usually does not need it).
 * Disabled items (`disabled` attribute or `aria-disabled="true"`) are skipped.
 */
export function handleRovingKeyDown(
  event: KeyboardEvent<HTMLElement>,
  options: {
    itemSelector: string;
    orientation?: "horizontal" | "vertical" | "both";
    loop?: boolean;
  },
): boolean {
  const { itemSelector, orientation = "horizontal", loop = true } = options;
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(itemSelector),
  ).filter(
    (el) => !el.hasAttribute("disabled") && el.dataset.disabled !== "true",
  );
  if (items.length === 0) return false;
  const current = items.findIndex((el) => el === document.activeElement);

  const forward =
    event.key === "ArrowRight" && orientation !== "vertical"
      ? true
      : event.key === "ArrowDown" && orientation !== "horizontal";
  const backward =
    event.key === "ArrowLeft" && orientation !== "vertical"
      ? true
      : event.key === "ArrowUp" && orientation !== "horizontal";

  let next = -1;
  if (forward)
    next = current + 1 >= items.length ? (loop ? 0 : current) : current + 1;
  else if (backward)
    next = current - 1 < 0 ? (loop ? items.length - 1 : current) : current - 1;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = items.length - 1;
  else return false;

  event.preventDefault();
  items[next]?.focus();
  return true;
}
