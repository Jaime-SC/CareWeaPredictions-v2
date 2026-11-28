"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** Chromium-only event, not in lib.dom. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** Set by the inline script in app/layout.tsx when the event fires before hydration. */
    __cwpInstall?: BeforeInstallPromptEvent;
  }
}

const DISMISSED_KEY = "cwp-install-dismissed";

/** Offers installation once; "Ahora no" (or the browser's own dismiss) silences it for good on this device. */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (localStorage.getItem(DISMISSED_KEY)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading an event that fired before hydration
    if (window.__cwpInstall) setDeferred(window.__cwpInstall);
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep the mini-infobar away; we ask in our own words
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const close = () => {
    localStorage.setItem(DISMISSED_KEY, "1");
    setDeferred(null);
  };

  const install = async () => {
    if (!deferred) return;
    try {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      if (outcome === "dismissed") localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // prompt() rejects if the browser already used or expired the event; nothing to recover.
    } finally {
      setDeferred(null); // a prompt event can only be used once
    }
  };

  return (
    <AnimatePresence>
      {deferred && (
        <motion.aside
          aria-label="Instalar la app"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 rounded-2xl border bg-card p-4 shadow-overlay md:inset-x-auto md:right-8 md:bottom-28 md:w-80"
        >
          <p className="font-medium">Instala CareWeaPredictions</p>
          <p className="mt-1 text-sm text-pretty text-muted-foreground">Ábrela como app, sin la barra del navegador.</p>
          <div className="mt-3 flex gap-2">
            <Button className="h-11 flex-1" onClick={install}>
              Instalar
            </Button>
            <Button className="h-11 flex-1" variant="ghost" onClick={close}>
              Ahora no
            </Button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
