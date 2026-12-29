import "server-only";

import { cache } from "react";

import type { SupabaseClient as BaseClient } from "@supabase/supabase-js";

type AuthClient = { auth: Pick<BaseClient["auth"], "getSession" | "getUser"> };
type UserResponse = Awaited<ReturnType<BaseClient["auth"]["getUser"]>>;

/**
 * V2.0.15 (F-06). One server request (a Server Action or a render) used to ask the Auth
 * server "who is this token?" two or three times: the live-session guard, the active-context
 * resolver and `getCurrentUser` each called `auth.getUser()`.
 *
 * `getVerifiedUser` answers every read-path caller from ONE Auth round trip per request,
 * while keeping `getUser()`'s guarantee that the token is verified by the Auth server:
 *
 *  - The memo lives in React's per-request `cache`, so nothing is shared across requests,
 *    users or organizations, and nothing outlives the request that made it.
 *  - It is keyed by the access token read from this request's cookies. A sign-in, sign-out
 *    or token refresh changes the token, so a changed identity can never hit an older
 *    answer; with no token there is nothing to key on and the call is not memoised.
 *  - A failed or empty answer is never kept: the next caller asks the Auth server again.
 *  - Callers that change the session (sign in / sign out / switch) keep calling
 *    `supabase.auth.getUser()` directly; they are not part of this memo.
 *
 * It verifies identity only. Authorisation (membership, role, module, location) is still
 * read fresh by every caller.
 */
const requestMemo = cache(() => new Map<string, Promise<UserResponse>>());

export async function getVerifiedUser(
  supabase: AuthClient,
): Promise<UserResponse> {
  let token: string | undefined;
  try {
    // Reads the cookie-held session locally (no Auth round trip for a fresh token).
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token;
  } catch {
    token = undefined;
  }
  if (!token) return supabase.auth.getUser();

  const memo = requestMemo();
  const known = memo.get(token);
  if (known) return known;

  const pending = supabase.auth.getUser();
  memo.set(token, pending);
  void pending.then(
    (result) => {
      if (!result?.data?.user || result.error) memo.delete(token);
    },
    () => memo.delete(token),
  );
  return pending;
}
