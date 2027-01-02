/**
 * Dialog "click-through" guard.
 *
 * A confirmation button inside a modal closes the modal. If the person
 * double-clicks (or double-taps) it, the FIRST click closes the dialog and the
 * SECOND click of the same gesture then lands on whatever page control now sits
 * under the pointer. The second click of a multi-click gesture carries
 * `event.detail > 1`, so after a dialog closes we swallow only those repeat
 * clicks, in the capture phase, before any page handler sees them.
 *
 * It is not a delay: a genuine new click (`detail <= 1`) removes the guard at
 * once and is never blocked. The guard also expires on its own shortly after
 * the dialog closes so it can never linger.
 */
const GUARD_MS = 700;

let active: { remove: () => void } | null = null;

export function swallowRepeatClicks(): void {
  if (typeof document === "undefined") return;
  active?.remove();

  const onClick = (event: MouseEvent) => {
    if (event.detail > 1) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      return;
    }
    remove();
  };
  const timer = window.setTimeout(() => remove(), GUARD_MS);
  function remove() {
    window.clearTimeout(timer);
    document.removeEventListener("click", onClick, true);
    if (active?.remove === remove) active = null;
  }

  document.addEventListener("click", onClick, true);
  active = { remove };
}
