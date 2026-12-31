"use client";

import { useEffect, useRef } from "react";

import { swallowRepeatClicks } from "@/components/ui/swallow-repeat-clicks";

/**
 * The open/close + focus-restoration behaviour shared by Dialog and Sheet
 * (previously inlined in Dialog; moved here unchanged so there is ONE
 * implementation of design-system correction #5).
 *
 * The native `<dialog>` provides the focus trap, Escape and top layer. This
 * hook (1) calls showModal()/close() when `open` changes, (2) moves focus to
 * `initialFocus` (a selector inside the dialog) so confirmations can land on
 * the safe choice, and (3) restores focus to the opener when a conditionally
 * rendered dialog is removed instead of closed (mobile "More" sheet).
 */
export function useNativeDialog(open: boolean, initialFocus?: string) {
  const ref = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (
      open &&
      document.activeElement instanceof HTMLElement &&
      !dialog.contains(document.activeElement)
    )
      triggerRef.current = document.activeElement;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      if (initialFocus) {
        dialog.querySelector<HTMLElement>(initialFocus)?.focus();
      }
    }
    // A modal that was open just closed: stop the rest of a double-click from
    // activating the page control underneath it (see swallow-repeat-clicks).
    if (!open && wasOpen.current) swallowRepeatClicks();
    wasOpen.current = open;
    if (!open && dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
    // Conditional callers remove an open dialog instead of rendering open=false.
    // Removal alone does not consistently restore native focus (mobile More).
    // Do not call close() here: Strict Mode's simulated effect cleanup would
    // queue a close event that dismisses the newly reopened dialog.
    if (open)
      return () => {
        if (!dialog.isConnected && triggerRef.current?.isConnected)
          triggerRef.current.focus();
      };
  }, [open, initialFocus]);

  return ref;
}
