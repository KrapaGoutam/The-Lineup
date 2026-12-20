"use server";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { getKioskDeviceCookie } from "../data/kiosk-cookie";
import { hashDeviceToken, hashSessionToken } from "../data/kiosk-crypto";
import { verifyKioskPin } from "../data/kiosk-pin-verification";
import {
  KIOSK_MANAGEMENT_COOKIE,
  managementCommandSchema,
  revokeManagementSession,
  runManagementCommand,
  type KioskManagementState,
} from "../data/kiosk-management-session";
import type { ActionResult } from "./kiosk-clock-actions";

export async function kioskManagementSignInAction(input: {
  pin: string;
}): Promise<ActionResult<KioskManagementState>> {
  try {
    const verified = await verifyKioskPin(input, "management");
    if (!verified.ok) return verified;
    const deviceToken = await getKioskDeviceCookie();
    if (!deviceToken) return { ok: false, error: "Device is not paired." };
    const token = "kiosk_mgmt_" + randomBytes(32).toString("hex");
    const { data, error } = await verified.admin.rpc("kiosk_management_start", {
      p_profile_id: verified.profileId,
      p_device_hash: hashDeviceToken(deviceToken),
      p_token_hash: hashSessionToken(token),
    });
    if (error || !data)
      return { ok: false, error: "Management access is unavailable." };
    (await cookies()).set(KIOSK_MANAGEMENT_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/kiosk",
      maxAge: 3600,
    });
    const state = await runManagementCommand({ command: "status" });
    return state
      ? { ok: true, data: state }
      : { ok: false, error: "Management access is unavailable." };
  } catch {
    return { ok: false, error: "Management sign-in failed. Try again." };
  }
}

export async function kioskManagementCommandAction(
  input: unknown,
): Promise<ActionResult<KioskManagementState>> {
  const parsed = managementCommandSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Invalid management request." };
  try {
    const state = await runManagementCommand(parsed.data);
    return state
      ? { ok: true, data: state }
      : {
          ok: false,
          error: "Management access expired or is no longer authorized.",
          code: "session_expired",
        };
  } catch {
    return { ok: false, error: "Management service unavailable. Try again." };
  }
}

export async function kioskManagementLogoutAction(): Promise<
  ActionResult<null>
> {
  try {
    await revokeManagementSession();
    (await cookies()).set(KIOSK_MANAGEMENT_COOKIE, "", {
      path: "/kiosk",
      maxAge: 0,
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
    });
    return { ok: true, data: null };
  } catch {
    return { ok: false, error: "Sign-out failed. Try again." };
  }
}

/** The employee screen always enters management through a fresh PIN challenge. */
export async function kioskManagementBeginAction(): Promise<void> {
  await revokeManagementSession();
  redirect("/kiosk/manage", RedirectType.replace);
}
