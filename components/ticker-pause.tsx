"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** WCAG 2.2.2: anything that moves for more than 5 s needs a pause control, not just hover. */
export function TickerPause({ children }: { children: React.ReactNode }) {
  const [paused, setPaused] = useState(false);
  return (
    <div className={paused ? "[&_.animate-marquee]:[animation-play-state:paused]" : undefined}>
      {children}
      <Button className="mt-2" variant="ghost" size="sm" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
        {paused ? "Reanudar cinta" : "Pausar cinta"}
      </Button>
    </div>
  );
}
