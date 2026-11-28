"use client";

import { TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A section whose server data failed. "Reintentar" re-renders the server components (router.refresh),
 * or calls `onRetry` when an error boundary owns the retry.
 */
export function ErrorState({ title, note, onRetry, className }: { title: string; note: string; onRetry?: () => void; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="alert" className={cn("grid min-h-64 place-items-center rounded-2xl border bg-card px-6 py-10 text-center", className)}>
      <div className="max-w-sm">
        <TriangleAlert aria-hidden="true" className="mx-auto size-6 text-risk" />
        <h2 className="mt-3 text-xl font-semibold text-balance">{title}</h2>
        <p className="mt-2 text-sm text-pretty text-muted-foreground">{note}</p>
        <Button className="mt-5 h-11 px-5" variant="outline" disabled={pending} onClick={() => start(() => (onRetry ? onRetry() : router.refresh()))}>
          {pending ? "Reintentando…" : "Reintentar"}
        </Button>
      </div>
    </div>
  );
}
