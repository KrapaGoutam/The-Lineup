import { getKioskDeviceStatusAction } from "@/features/kiosk/actions/kiosk-pairing-actions";
import { KioskApp } from "@/features/kiosk/components/kiosk-app";
import { KioskPairingScreen } from "@/features/kiosk/components/kiosk-pairing-screen";
import { revokeManagementSession } from "@/features/kiosk/data/kiosk-management-session";

export const dynamic = "force-dynamic";

export default async function KioskPage() {
  await revokeManagementSession();
  const statusRes = await getKioskDeviceStatusAction();

  if (!statusRes.ok || !statusRes.data.paired || !statusRes.data.context) {
    return <KioskPairingScreen />;
  }

  return <KioskApp context={statusRes.data.context} />;
}
