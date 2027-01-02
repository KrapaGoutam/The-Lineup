import type { Viewport } from "next";

/**
 * Phase 4D: the management workspace is a dense, read-and-act surface used by
 * managers, so pinch-to-zoom is enabled here (the layout is verified at 200%).
 * The parent kiosk layout locks zoom for the staff clock-in screens; nested
 * viewport values merge key by key, so each locked key is overridden
 * explicitly. The staff kiosk route is not affected.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export default function KioskManageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
