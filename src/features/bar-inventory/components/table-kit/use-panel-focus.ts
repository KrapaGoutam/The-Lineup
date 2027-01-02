"use client";

import { useEffect, type RefObject } from "react";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Focus management for the Columns panel.
 *  - On open, focus moves to the first control inside the panel.
 *  - On close, focus returns to the trigger.
 *  - Below `lg` the panel is a modal sheet with a backdrop, so Tab and
 *    Shift+Tab wrap inside it. On desktop it is a popover and Tab may leave.
 */
export function usePanelFocus(
  open: boolean,
  panelRef: RefObject<HTMLElement | null>,
  triggerRef: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    const items = () =>
      panel ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
    items()[0]?.focus();

    const isModal = () => !window.matchMedia("(min-width: 1024px)").matches;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !panel || !isModal()) return;
      const list = items();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      trigger?.focus();
    };
    // refs are stable objects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}
