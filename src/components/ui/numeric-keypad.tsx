"use client";

import { CornerDownLeft, Delete } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * On-screen numeric keypad (PIN entry). Extracted from the sign-in screen
 * with identical markup, labels and behaviour (Feature 013): additive beside
 * the typed input, never a replacement, and it only writes through the
 * callbacks so typing and tapping cannot diverge. It never stores, logs or
 * echoes digits itself.
 *
 * - `disabled` mirrors the caller's pending flag so a request in flight
 *   cannot be double-triggered by a second tap.
 * - `leftKey="enter"` (default) renders the real `type="submit"` Enter key,
 *   which participates in the surrounding `<form>` like a physical Enter.
 *   `leftKey="clear"` renders a Clear key instead (the approved Option B
 *   layout) and needs `onClear`.
 * - `hideOnFinePointer` hides it only on a desktop-width AND fine-pointer
 *   (mouse / trackpad) device; a coarse-pointer tablet keeps it at any
 *   width. Set it to false to always show it.
 */
export function NumericKeypad({
  onDigit,
  onBackspace,
  onClear,
  disabled,
  leftKey = "enter",
  hideOnFinePointer = true,
  className,
}: {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onClear?: () => void;
  disabled: boolean;
  leftKey?: "enter" | "clear";
  hideOnFinePointer?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mt-3 grid grid-cols-3 gap-2",
        hideOnFinePointer &&
          "[@media(min-width:64rem)_and_(pointer:fine)]:hidden",
        className,
      )}
      aria-label="Numeric keypad"
    >
      {KEYPAD_DIGITS.map((digit) => (
        <Button
          key={digit}
          type="button"
          variant="secondary"
          className="h-14 font-mono text-lg font-semibold"
          aria-label={`Digit ${digit}`}
          onClick={() => onDigit(digit)}
          disabled={disabled}
        >
          {digit}
        </Button>
      ))}
      {leftKey === "clear" ? (
        <Button
          type="button"
          variant="secondary"
          className="h-14"
          aria-label="Clear"
          onClick={() => onClear?.()}
          disabled={disabled}
        >
          Clear
        </Button>
      ) : (
        <Button
          type="submit"
          variant="secondary"
          className="h-14"
          aria-label="Enter"
          disabled={disabled}
        >
          <CornerDownLeft aria-hidden="true" />
        </Button>
      )}
      <Button
        type="button"
        variant="secondary"
        className="h-14 font-mono text-lg font-semibold"
        aria-label="Digit 0"
        onClick={() => onDigit("0")}
        disabled={disabled}
      >
        0
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="h-14"
        aria-label="Backspace"
        onClick={onBackspace}
        disabled={disabled}
      >
        <Delete aria-hidden="true" />
      </Button>
    </div>
  );
}
