import type { MetadataRoute } from "next";

// Installable without a service worker (Chromium no longer requires one); no offline mode by decision (docs/PLAN.md).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CareWeaPredictions",
    short_name: "CareWea",
    description: "Picks seguros de fútbol con modelo Poisson y gestión de bankroll.",
    lang: "es-CL",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0B1C14",
    theme_color: "#1B4532",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
