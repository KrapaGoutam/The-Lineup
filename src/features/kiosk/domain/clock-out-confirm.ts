/**
 * Phase 4D — inline Clock Out confirmation (pure state machine).
 *
 * The kiosk Clock Out used to submit on the first tap with a fresh
 * idempotency key per click. The approved design adds a lightweight inline
 * confirm step. Rules encoded here (and unit-tested):
 *  - one idempotency key is minted per confirmation attempt (when the confirm
 *    step opens) and reused for every submit/retry of that attempt;
 *  - submit is ignored unless the attempt is confirming or failed, so a second
 *    tap while the request is in flight cannot produce a second request;
 *  - cancel discards the attempt (a later attempt mints a new key).
 * No new backend state: the same `kioskClockOutAction({ idempotencyKey })`.
 */
export type ClockOutConfirmPhase =
  | "idle"
  | "confirming"
  | "submitting"
  | "failed";

export interface ClockOutConfirmState {
  readonly phase: ClockOutConfirmPhase;
  readonly idempotencyKey: string | null;
  readonly error: string | null;
}

export type ClockOutConfirmEvent =
  | { readonly type: "request"; readonly idempotencyKey: string }
  | { readonly type: "cancel" }
  | { readonly type: "submit" }
  | { readonly type: "failed"; readonly error: string }
  | { readonly type: "succeeded" };

export const CLOCK_OUT_CONFIRM_INITIAL: ClockOutConfirmState = {
  phase: "idle",
  idempotencyKey: null,
  error: null,
};

export function clockOutConfirmReducer(
  state: ClockOutConfirmState,
  event: ClockOutConfirmEvent,
): ClockOutConfirmState {
  switch (event.type) {
    case "request":
      // Only an idle attempt opens the confirm step; re-requesting while one
      // is open must not replace its key.
      return state.phase === "idle"
        ? {
            phase: "confirming",
            idempotencyKey: event.idempotencyKey,
            error: null,
          }
        : state;
    case "cancel":
      // Never cancel a request that is already in flight.
      return state.phase === "submitting" ? state : CLOCK_OUT_CONFIRM_INITIAL;
    case "submit":
      return state.phase === "confirming" || state.phase === "failed"
        ? { ...state, phase: "submitting", error: null }
        : state;
    case "failed":
      return state.phase === "submitting"
        ? { ...state, phase: "failed", error: event.error }
        : state;
    case "succeeded":
      return state.phase === "submitting" ? CLOCK_OUT_CONFIRM_INITIAL : state;
  }
}

export function newClockOutIdempotencyKey(): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `kiosk-out-${Date.now()}-${rand}`;
}
