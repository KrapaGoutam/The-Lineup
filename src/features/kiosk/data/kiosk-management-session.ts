import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getKioskDeviceCookie } from "./kiosk-cookie";
import { hashDeviceToken, hashSessionToken } from "./kiosk-crypto";

export const KIOSK_MANAGEMENT_COOKIE = "lineup_kiosk_mgmt";

const workspaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  organizationName: z.string(),
});

const managementStateSchema = z.object({
  authority: z.enum(["owner", "manager"]),
  locationId: z.uuid(),
  locationName: z.string(),
  organizationId: z.uuid(),
  organizationName: z.string(),
  homeLocationName: z.string(),
  allowManagers: z.boolean(),
  expiresAt: z.string(),
  absoluteExpiresAt: z.string(),
  workspaces: z.array(workspaceSchema),
});

export type KioskManagementState = z.infer<typeof managementStateSchema>;

export const managementCommandSchema = z.discriminatedUnion("command", [
  z.object({ command: z.literal("status") }),
  z.object({ command: z.literal("continue") }),
  z.object({ command: z.literal("switch"), locationId: z.uuid() }),
  z.object({
    command: z.literal("toggle"),
    locationId: z.uuid(),
    allowManagers: z.boolean(),
  }),
]);

export type ManagementCommand = z.infer<typeof managementCommandSchema>;

export async function managementCredentials() {
  const deviceToken = await getKioskDeviceCookie();
  const token = (await cookies()).get(KIOSK_MANAGEMENT_COOKIE)?.value;
  if (!deviceToken || !token || !/^kiosk_mgmt_[a-f0-9]{64}$/.test(token))
    return null;
  return {
    p_device_hash: hashDeviceToken(deviceToken),
    p_token_hash: hashSessionToken(token),
  };
}

export async function runManagementCommand(
  command: ManagementCommand,
): Promise<KioskManagementState | null> {
  const credentials = await managementCredentials();
  if (!credentials) return null;
  const { data, error } = await createAdminClient().rpc(
    "kiosk_management_command",
    {
      ...credentials,
      p_command: command.command,
      ...("locationId" in command ? { p_location_id: command.locationId } : {}),
      ...("allowManagers" in command
        ? { p_allow_managers: command.allowManagers }
        : {}),
    },
  );
  if (error) throw new Error("Management service unavailable.");
  const parsed = managementStateSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** Returning to the public employee entry ends management authority. */
export async function revokeManagementSession(): Promise<void> {
  const credentials = await managementCredentials();
  if (!credentials) return;
  const { error } = await createAdminClient().rpc("kiosk_management_command", {
    ...credentials,
    p_command: "logout",
  });
  if (error) throw new Error("Management sign-out failed.");
}
