import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { withDeadline } from "@/lib/deadline";

/** Best-effort session refresh must never hold a request longer than this. */
export const PROXY_REFRESH_TIMEOUT_MS = 5_000;

export async function refreshSupabaseSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey || process.env.NEXT_PUBLIC_DEMO_MODE === "true") {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet)
          request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // V2.0.15: the refresh is best-effort and BOUNDED. This runs in front of every
  // page, RSC fetch and Server Action, so an auth service that is slow or down
  // must not stall (or 500) all of them. The proxy never authorizes: pages and
  // actions re-verify with `getUser()` / `requireLiveSession`, so skipping a
  // refresh fails closed (the request is treated as signed out and the person
  // is sent to sign-in), it never lets a request through.
  try {
    await withDeadline(supabase.auth.getClaims(), PROXY_REFRESH_TIMEOUT_MS);
  } catch {
    // Timeout or transport failure: continue with the cookies as they are.
  }
  return response;
}
