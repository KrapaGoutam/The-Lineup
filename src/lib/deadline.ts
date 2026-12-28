/**
 * V2.0.15 bounded waits.
 *
 * Every wait on the sign-in / workspace-recovery path must end. A request that
 * never settles used to leave a loading screen on display until the browser was
 * refreshed. These helpers turn "never" into a typed failure that the existing
 * Retry / Failed screens already handle.
 *
 * Nothing here is authorization. A timeout always resolves to the SAFE side
 * (retry, sign-in, or "no conclusion"), never to a cached workspace.
 */

/** Sign-out / passcode / context calls on a normal connection finish well under this. */
export const AUTH_REQUEST_TIMEOUT_MS = 15_000;
/** A passive re-check is advisory; give up sooner so the next trigger can retry. */
export const VERIFY_TIMEOUT_MS = 12_000;
/** How long a transition screen may show before it offers a manual way out. */
export const LOADING_ESCAPE_MS = 12_000;

export class DeadlineError extends Error {
  constructor(message = "The request took too long.") {
    super(message);
    this.name = "DeadlineError";
  }
}

/**
 * Rejects with {@link DeadlineError} if `work` has not settled within `ms`.
 * The underlying promise is not cancelled (a Server Action cannot be); its late
 * result is simply ignored.
 */
export function withDeadline<T>(
  work: Promise<T>,
  ms: number = AUTH_REQUEST_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DeadlineError()), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** `fetch` that aborts (body included) after `ms`; rejects like a network failure. */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  ms: number = AUTH_REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
