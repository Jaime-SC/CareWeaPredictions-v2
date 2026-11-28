import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow LAN access in `next dev` (e.g. phone/PC via 192.168.x.x)
  allowedDevOrigins: ["192.168.0.105"],
  // The route indicator sits bottom-left, on top of the Android bottom bar; errors still surface.
  devIndicators: false,
};

export default nextConfig;
