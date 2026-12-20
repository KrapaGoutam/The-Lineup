import { redirect } from "next/navigation";
import { getKioskDeviceStatusAction } from "@/features/kiosk/actions/kiosk-pairing-actions";
import { KioskManagementShell } from "@/features/kiosk/components/kiosk-management-shell";
import { runManagementCommand } from "@/features/kiosk/data/kiosk-management-session";

export const dynamic = "force-dynamic";

export default async function KioskManagePage() {
  const pairing = await getKioskDeviceStatusAction();
  if (!pairing.ok || !pairing.data.paired || !pairing.data.context)
    redirect("/kiosk");
  const state = await runManagementCommand({ command: "status" }).catch(
    () => null,
  );
  return (
    <KioskManagementShell context={pairing.data.context} initialState={state} />
  );
}
