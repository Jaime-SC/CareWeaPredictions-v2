import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Geist_Mono, Schibsted_Grotesk } from "next/font/google";
import { AppNav } from "@/components/shell/app-nav";
import { InstallPrompt } from "@/components/shell/install-prompt";
import { SiteHeader } from "@/components/shell/site-header";
import { Providers } from "./providers";
import "./globals.css";

// opsz axis: large sizes get the display cut automatically (font-optical-sizing: auto).
const display = Big_Shoulders({
  variable: "--font-big-shoulders",
  subsets: ["latin"],
  axes: ["opsz"],
  // next/font has no fallback metrics for this family; declare the fallback ourselves.
  adjustFontFallback: false,
  fallback: ["Arial Narrow", "sans-serif"],
});
const sans = Schibsted_Grotesk({ variable: "--font-schibsted", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "CareWeaPredictions", template: "%s · CareWeaPredictions" },
  description: "Predicciones de fútbol con modelos Poisson y contexto multi-fuente.",
  applicationName: "CareWeaPredictions",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#1b4532",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // scroll-padding: a focused control scrolled into view never lands under the bottom bar or the Dock (WCAG 2.4.11).
  return (
    <html lang="es" suppressHydrationWarning className={`scroll-pb-24 md:scroll-pb-28 ${display.variable} ${sans.variable} ${mono.variable}`}>
      <body className="min-h-dvh">
        {/* Chromium can fire beforeinstallprompt before React hydrates: keep the event for <InstallPrompt>. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `addEventListener("beforeinstallprompt",function(e){if(!localStorage.getItem("cwp-install-dismissed")){e.preventDefault();window.__cwpInstall=e}})`,
          }}
        />
        <Providers>
          <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-2">
            Saltar al contenido
          </a>
          <SiteHeader />
          {/* Bottom padding clears the bar (mobile) or the Dock (desktop). */}
          <div id="contenido" className="pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-28">
            {children}
          </div>
          <AppNav />
          <InstallPrompt />
        </Providers>
      </body>
    </html>
  );
}
