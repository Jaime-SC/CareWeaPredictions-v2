"use client";

import { Pause, Play } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** WCAG 2.2.2: anything that moves for more than 5 s needs a pause control, not just hover. */
export function TickerPause({ children }: { children: React.ReactNode }) {
  const [paused, setPaused] = useState(false);
  return (
    <div className={paused ? "[&_.animate-marquee]:[animation-play-state:paused]" : undefined}>
      {children}
      {/* Outlined with an icon: as a ghost it read as a caption, not as a control. */}
      <Button className="mt-3 h-11 px-4" variant="outline" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
        {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
        {paused ? "Reanudar cinta" : "Pausar cinta"}
      </Button>
    </div>
  );
}
