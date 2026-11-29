import BackgroundPaths from "@/components/kokonutui/background-paths";
import { cn } from "@/lib/utils";

/** Background Paths empty state. `children` is the way out (a link or a retry). */
export function EmptyState({ empty, note, children, className }: { empty: string; note: string; children?: React.ReactNode; className?: string }) {
  return (
    // speed 0: lines draw in once and hold still (no endless motion without a pause control).
    <BackgroundPaths className={cn("min-h-[min(60dvh,28rem)] rounded-2xl border", className)} count={30} speed={0}>
      <div className="relative max-w-sm px-6 text-center">
        <h2 className="text-2xl font-semibold text-balance">{empty}</h2>
        <p className="mt-2 text-sm text-pretty text-muted-foreground">{note}</p>
        {children}
      </div>
    </BackgroundPaths>
  );
}
