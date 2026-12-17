import type { NextConfig } from "next";
import { cspHeader, strictCspReportOnlyHeader } from "./lib/csp";

/**
 * Security headers sent by the app itself, so they hold on any host (Vercel preview, the VPS behind
 * Caddy, a CDN). Caddy adds HSTS and frame-ancestors on the VPS; these never contradict it.
 *
 * The Content-Security-Policy is built in lib/csp.ts (it keeps 'unsafe-inline' for scripts on purpose: a nonce would make every
 * page render per request and cost ~85% of the throughput).
 */
export const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Permissions-Policy",
    // The store uses only clipboard-write (copy the InstaPay / Vodafone Cash destination).
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), midi=(), magnetometer=(), gyroscope=(), accelerometer=(), display-capture=(), xr-spatial-tracking=(), browsing-topics=(), interest-cohort=(), clipboard-write=(self)",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  // Do not advertise the framework.
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...securityHeaders,
          cspHeader(),
          ...(strictCspReportOnlyHeader() ? [strictCspReportOnlyHeader()!] : []),
        ],
      },
    ];
  },
};

export default nextConfig;
