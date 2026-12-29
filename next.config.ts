import type { NextConfig } from "next";

/**
 * V2.0.15 Phase 2: baseline browser security headers. The app embeds nothing, is never framed,
 * and uses no camera, microphone, location, payment or USB API, so these cannot change behaviour.
 * A Content-Security-Policy is deliberately NOT set here: Next.js needs per-request nonces for
 * its inline bootstrap scripts, which is a separate, report-only-first change (see
 * docs/features/v2-0-15-stability-performance/PHASE2-PROGRESS.md).
 */
export const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  experimental: {
    // A Bar Inventory import may be up to 5 MB of CSV text, or a 5 MB workbook
    // sent as base64 (about 6.7 MB); the default
    // Server Action body limit is 1 MB.
    serverActions: { bodySizeLimit: "8mb" },
  },
};

export default nextConfig;
