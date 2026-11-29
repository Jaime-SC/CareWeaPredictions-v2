import type { NextConfig } from "next";

// Local measurement build (Playwright, Lighthouse): a production build that reads e2e/data.ts fixtures.
const e2eBuild = process.env.E2E_BUILD === "1";
if (e2eBuild && process.env.VERCEL) throw new Error("E2E_BUILD is local-only: refusing to build a fixture build on Vercel.");

const nextConfig: NextConfig = {
  // Allow LAN access in `next dev` (e.g. phone/PC via 192.168.x.x)
  allowedDevOrigins: ["192.168.0.105"],
  // The route indicator sits bottom-left, on top of the Android bottom bar; errors still surface.
  devIndicators: false,
  // Always inlined, so a normal build compiles the fixture branch out (app/_server/source.ts).
  env: { E2E_BUILD: e2eBuild ? "1" : "" },
  // Never the folder a deploy ships.
  ...(e2eBuild && { distDir: ".next-e2e" }),
};

export default nextConfig;
