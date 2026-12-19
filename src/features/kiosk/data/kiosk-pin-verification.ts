import "server-only";

import { z } from "zod";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  clearKioskDeviceCookie,
  clearKioskSessionCookie,
  getKioskDeviceCookie,
} from "../data/kiosk-cookie";
import { getKioskDeviceByToken } from "../data/kiosk-device-data";
import {
  createGlobalPasscodeLocator,
  createPasscodeLocator,
  createPersonAuthPassword,
} from "@/lib/passcode-security";
import {
  FINGERPRINT_WINDOW_MINUTES,
  ORGANIZATION_WINDOW_MINUTES,
  RECENT_SUCCESS_EXEMPTION_HOURS,
  organizationCountWindowStart,
  shouldLockFingerprint,
  shouldLockOrganization,
} from "@/features/auth/domain/rate-limit";
import {
  verifyPasscode,
  type VerifyPasscodeResult,
} from "@/features/auth/data/passcode-verify";
const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "PIN must be exactly 4 digits");

class KioskAttemptAccountingError extends Error {}

/**
 * Verifies that the kiosk tablet cookie is present and represents an active device.
 */
export async function verifyKioskDeviceContext() {
  const token = await getKioskDeviceCookie();
  if (!token) {
    return {
      ok: false as const,
      error: "Device is not paired.",
      code: "device_unpaired",
    };
  }

  const admin = createAdminClient();
  const deviceRes = await getKioskDeviceByToken(admin, token);
  if (!deviceRes.ok || !deviceRes.data) {
    await clearKioskDeviceCookie();
    await clearKioskSessionCookie(admin);
    return {
      ok: false as const,
      error: "Device registration is invalid or revoked.",
      code: "device_revoked",
    };
  }

  if (deviceRes.data.status !== "active") {
    await clearKioskDeviceCookie();
    await clearKioskSessionCookie(admin);
    return {
      ok: false as const,
      error: "This kiosk device has been revoked.",
      code: "device_revoked",
    };
  }

  return { ok: true as const, device: deviceRes.data, admin };
}

export async function verifyKioskPin(
  input: { readonly pin: string },
  purpose: "employee" | "management",
) {
  try {
    const deviceCheck = await verifyKioskDeviceContext();
    if (!deviceCheck.ok) {
      return {
        ok: false as const,
        error: deviceCheck.error,
        code: deviceCheck.code,
      };
    }

    const { device, admin } = deviceCheck;

    const parsedPin = pinSchema.safeParse(input.pin);
    if (!parsedPin.success) {
      return {
        ok: false as const,
        error: "Please enter a valid 4-digit PIN.",
        code: "invalid_pin_format",
      };
    }

    const pin = parsedPin.data;
    const fingerprint = `kiosk:${device.deviceId}`;

    // Rate limit check: Device-specific lockout (5 failed attempts in 15 mins)
    const fingerprintWindowStart = new Date(
      Date.now() - FINGERPRINT_WINDOW_MINUTES * 60_000,
    ).toISOString();

    const { count: fingerprintFailures, error: fingerprintError } = await admin
      .from("passcode_login_attempts")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", device.organizationId)
      .eq("fingerprint", fingerprint)
      .eq("succeeded", false)
      .gte("attempted_at", fingerprintWindowStart);

    if (fingerprintError) {
      console.error(
        "kioskAuthenticatePinAction fingerprint rate-limit error",
        fingerprintError,
      );
      return {
        ok: false as const,
        error:
          "Authentication service temporarily unavailable. Please try again.",
        code: "rate_limit_unavailable",
      };
    }

    if (shouldLockFingerprint(fingerprintFailures ?? 0)) {
      return {
        ok: false as const,
        error:
          "Too many failed attempts on this kiosk. Please try again in 15 minutes.",
        code: "device_lockout",
      };
    }

    // Rate limit check: Organization-wide lockout
    const orgWindowStart = new Date(
      Date.now() - ORGANIZATION_WINDOW_MINUTES * 60_000,
    );
    const recentSuccessCutoff = new Date(
      Date.now() - RECENT_SUCCESS_EXEMPTION_HOURS * 60 * 60_000,
    ).toISOString();

    const [recentSuccessRes, lastResetRes] = await Promise.all([
      admin
        .from("passcode_login_attempts")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", device.organizationId)
        .eq("fingerprint", fingerprint)
        .eq("succeeded", true)
        .gte("attempted_at", recentSuccessCutoff),
      admin
        .from("passcode_lockout_resets")
        .select("cleared_at")
        .eq("organization_id", device.organizationId)
        .order("cleared_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (recentSuccessRes.error) {
      console.error(
        "kioskAuthenticatePinAction recentSuccess rate-limit error",
        recentSuccessRes.error,
      );
      return {
        ok: false as const,
        error:
          "Authentication service temporarily unavailable. Please try again.",
        code: "rate_limit_unavailable",
      };
    }

    if (lastResetRes.error) {
      console.error(
        "kioskAuthenticatePinAction lastReset rate-limit error",
        lastResetRes.error,
      );
      return {
        ok: false as const,
        error:
          "Authentication service temporarily unavailable. Please try again.",
        code: "rate_limit_unavailable",
      };
    }

    const recentSuccessCount = recentSuccessRes.count;
    const lastReset = lastResetRes.data;

    const organizationCountStart = organizationCountWindowStart({
      windowStart: orgWindowStart,
      lastResetAt: lastReset ? new Date(lastReset.cleared_at) : null,
    });

    const { count: organizationFailures, error: orgFailuresError } = await admin
      .from("passcode_login_attempts")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", device.organizationId)
      .eq("succeeded", false)
      .gte("attempted_at", organizationCountStart.toISOString());

    if (orgFailuresError) {
      console.error(
        "kioskAuthenticatePinAction orgFailures rate-limit error",
        orgFailuresError,
      );
      return {
        ok: false as const,
        error:
          "Authentication service temporarily unavailable. Please try again.",
        code: "rate_limit_unavailable",
      };
    }

    if (
      shouldLockOrganization({
        failureCountInWindow: organizationFailures ?? 0,
        fingerprintSucceededRecently: (recentSuccessCount ?? 0) > 0,
      })
    ) {
      return {
        ok: false as const,
        error:
          "Too many failed attempts across this restaurant. Ask a manager to clear the lockout or try again shortly.",
        code: "org_lockout",
      };
    }

    const recordFailureAttempt = async () => {
      const { error: insertError } = await admin
        .from("passcode_login_attempts")
        .insert({
          organization_id: device.organizationId,
          fingerprint,
          succeeded: false,
        });
      if (insertError) {
        console.error(
          "kioskAuthenticatePinAction failed to record attempt",
          insertError,
        );
        throw new KioskAttemptAccountingError();
      }
    };

    // Resolve both namespaces before choosing an identity. A personal PIN does
    // not require a credential row in every organization the person joins.
    const globalLocator = createGlobalPasscodeLocator(pin);
    const { data: personalAccount, error: personalError } = await admin
      .from("personal_pin_accounts")
      .select("profile_id, synthetic_email, locator, operation_id, updated_at")
      .eq("locator", globalLocator)
      .maybeSingle();
    const { data: organizationCredential, error: credentialError } = await admin
      .from("passcode_credentials")
      .select("profile_id, synthetic_email")
      .eq("organization_id", device.organizationId)
      .eq("locator", createPasscodeLocator(device.organizationId, pin))
      .eq("active", true)
      .maybeSingle();

    if (personalError || credentialError) {
      await recordFailureAttempt();
      return {
        ok: false as const,
        error:
          "Authentication service temporarily unavailable. Please try again.",
        code: "auth_unavailable",
      };
    }

    if (
      personalAccount?.operation_id ||
      (personalAccount &&
        organizationCredential &&
        personalAccount.profile_id !== organizationCredential.profile_id)
    ) {
      await recordFailureAttempt();
      return {
        ok: false as const,
        error: "PIN cannot be used here. Please ask a manager for help.",
        code: "pin_unavailable",
      };
    }

    if (!personalAccount && !organizationCredential) {
      await recordFailureAttempt();
      return {
        ok: false as const,
        error: "PIN not recognized.",
        code: "invalid_pin",
      };
    }

    const profileId = (personalAccount ?? organizationCredential)!.profile_id;
    const syntheticEmail = (personalAccount ?? organizationCredential)!
      .synthetic_email;
    // A legacy locator may outlive personal enrollment or rotation. It cannot
    // revive an old PIN, even if its Auth password still happens to verify.
    const { data: priorAccount, error: priorAccountError } = await admin
      .from("personal_pin_accounts")
      .select("locator, operation_id, updated_at")
      .eq("profile_id", profileId)
      .maybeSingle();
    if (
      priorAccountError ||
      priorAccount?.operation_id ||
      (personalAccount &&
        (!priorAccount ||
          priorAccount.locator !== globalLocator ||
          priorAccount.operation_id ||
          priorAccount.updated_at !== personalAccount.updated_at)) ||
      (!personalAccount && priorAccount && priorAccount.locator !== null)
    ) {
      await recordFailureAttempt();
      return {
        ok: false as const,
        error: "PIN not recognized.",
        code: "invalid_pin",
      };
    }

    // Verify location attendance mode
    const { data: locationData } = await admin
      .from("locations")
      .select("attendance_mode, active, archived_at")
      .eq("id", device.locationId)
      .eq("organization_id", device.organizationId)
      .single();

    if (
      !locationData ||
      !locationData.active ||
      locationData.archived_at !== null ||
      locationData.attendance_mode !== "internal_the_lineup"
    ) {
      await recordFailureAttempt();
      return {
        ok: false as const,
        error: "Internal attendance mode is not active for this location.",
        code: "attendance_mode_disabled",
      };
    }

    let roles: readonly string[] = [];
    if (purpose === "employee") {
      // Verify employee organization membership is active
      const { data: membership } = await admin
        .from("memberships")
        .select("roles, active")
        .eq("organization_id", device.organizationId)
        .eq("profile_id", profileId)
        .eq("active", true)
        .maybeSingle();

      if (!membership) {
        await recordFailureAttempt();
        return {
          ok: false as const,
          error: "Employee account is not active in this restaurant.",
          code: "inactive_member",
        };
      }

      // Verify location assignment (location_memberships)
      const { data: locMembership } = await admin
        .from("location_memberships")
        .select("active")
        .eq("location_id", device.locationId)
        .eq("profile_id", profileId)
        .eq("active", true)
        .maybeSingle();

      if (!locMembership) {
        await recordFailureAttempt();
        return {
          ok: false as const,
          error: "Employee is not assigned to this location.",
          code: "not_assigned_to_location",
        };
      }

      roles = membership.roles;
    } else {
      const { data: authority, error } = await admin.rpc(
        "kiosk_management_role",
        { p_profile_id: profileId, p_location_id: device.locationId },
      );
      if (error || !authority) {
        await recordFailureAttempt();
        return {
          ok: false as const,
          error: "Management access is unavailable for this PIN.",
          code: "management_denied",
        };
      }
    }

    // Verify credentials via Supabase Auth without writing session cookies
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
    const isolatedAuthClient = createSupabaseClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let verification: VerifyPasscodeResult;
    if (personalAccount) {
      // Enrolled accounts use only the canonical person password. Falling back
      // to a legacy password could make a stale credential valid again.
      const { data, error } = await isolatedAuthClient.auth.signInWithPassword({
        email: syntheticEmail,
        password: createPersonAuthPassword(profileId, pin),
      });
      verification = {
        ok: !error && Boolean(data.session),
        verifiedVia: !error && data.session ? "person" : null,
        session: data.session,
        user: data.user,
      };
    } else {
      verification = await verifyPasscode(isolatedAuthClient, {
        profileId,
        syntheticEmail,
        organizationId: device.organizationId,
        passcode: pin,
      });
    }

    if (!verification.ok) {
      await recordFailureAttempt();
      return {
        ok: false as const,
        error: "PIN verification failed.",
        code: "invalid_pin",
      };
    }

    // Reject a concurrent enrollment/reset or a changed account after Auth.
    const { data: currentAccount, error: currentAccountError } = await admin
      .from("personal_pin_accounts")
      .select("locator, operation_id, updated_at")
      .eq("profile_id", profileId)
      .maybeSingle();
    if (
      currentAccountError ||
      currentAccount?.operation_id ||
      currentAccount?.locator !== priorAccount?.locator ||
      currentAccount?.updated_at !== priorAccount?.updated_at
    ) {
      await isolatedAuthClient.auth.signOut().catch(() => {});
      await recordFailureAttempt();
      return {
        ok: false as const,
        error: "PIN not recognized.",
        code: "invalid_pin",
      };
    }

    // Personal enrollment/reset owns Auth password mutations under B5's durable
    // lock. Kiosk still verifies all supported schemes, but never races that
    // lifecycle by opportunistically overwriting the person's password.

    // Get an authenticated access token in-memory for this employee
    const signInData = verification.session
      ? { session: verification.session }
      : (
          await isolatedAuthClient.auth.signInWithPassword({
            email: syntheticEmail,
            password:
              verification.verifiedVia === "legacy"
                ? pin
                : verification.verifiedVia === "derived"
                  ? (
                      await import("@/lib/passcode-security")
                    ).createAuthPassword(device.organizationId, pin)
                  : (
                      await import("@/lib/passcode-security")
                    ).createPersonAuthPassword(profileId, pin),
          })
        ).data;

    if (!signInData?.session) {
      await recordFailureAttempt();
      return {
        ok: false as const,
        error: "Failed to establish employee session.",
        code: "auth_failed",
      };
    }

    const authenticatedUserId = signInData.session.user?.id;
    if (
      authenticatedUserId !== profileId ||
      (verification.user && verification.user.id !== profileId)
    ) {
      if (typeof isolatedAuthClient.auth?.signOut === "function") {
        await isolatedAuthClient.auth.signOut().catch(() => {});
      }
      await recordFailureAttempt();
      return {
        ok: false as const,
        error: "Authentication identity mismatch.",
        code: "auth_failed",
      };
    }

    // Only record success after all verification steps and Supabase sign-in succeed
    const { error: successAttemptError } = await admin
      .from("passcode_login_attempts")
      .insert({
        organization_id: device.organizationId,
        fingerprint,
        succeeded: true,
      });
    if (successAttemptError) {
      throw new KioskAttemptAccountingError();
    }

    // Get profile display name
    const { data: profile } = await admin
      .from("profiles")
      .select("display_name")
      .eq("id", profileId)
      .single();

    const displayName = profile?.display_name || "Employee";

    if (purpose === "management") {
      const { error } = await isolatedAuthClient.auth.signOut({
        scope: "local",
      });
      if (error)
        return {
          ok: false as const,
          error:
            "Authentication service temporarily unavailable. Please try again.",
          code: "auth_unavailable",
        };
    }
    return {
      ok: true as const,
      device,
      admin,
      profileId,
      displayName,
      roles,
      accessToken:
        purpose === "employee" ? signInData.session.access_token : null,
    };
  } catch (err: unknown) {
    if (err instanceof KioskAttemptAccountingError) {
      return {
        ok: false as const,
        error:
          "Authentication service temporarily unavailable. Please try again.",
        code: "rate_limit_unavailable",
      };
    }
    console.error("kioskAuthenticatePinAction unexpected error", err);
    return {
      ok: false as const,
      error: "An unexpected error occurred during PIN authentication.",
    };
  }
}
