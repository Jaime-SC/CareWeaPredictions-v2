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

/** Placeholder screen for routes whose data arrives in F4: title + empty state. */
export function EmptyScreen({ title, empty, note }: { title: string; empty: string; note: string }) {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-10">
      <h1 className="font-display text-display uppercase">{title}</h1>
      <EmptyState className="mt-6" empty={empty} note={note} />
    </main>
  );
}
