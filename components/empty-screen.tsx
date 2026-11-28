import BackgroundPaths from "@/components/kokonutui/background-paths";

/** Placeholder screen for routes whose data arrives in F3/F4: title + Background Paths empty state. */
export function EmptyScreen({ title, empty, note }: { title: string; empty: string; note: string }) {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-10">
      <h1 className="font-display text-display uppercase">{title}</h1>
      {/* speed 0: lines draw in once and hold still (no endless motion without a pause control). */}
      <BackgroundPaths className="mt-6 min-h-[min(60dvh,28rem)] rounded-2xl border" count={30} speed={0}>
        <div className="relative max-w-sm px-6 text-center">
          <h2 className="text-2xl font-semibold text-balance">{empty}</h2>
          <p className="mt-2 text-sm text-pretty text-muted-foreground">{note}</p>
        </div>
      </BackgroundPaths>
    </main>
  );
}
