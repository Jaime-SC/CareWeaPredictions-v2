"use client";

import NumberFlow from "@number-flow/react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import * as z from "zod/mini";
import { CLP, clp } from "@/components/format";
import { type IslandTask, StatusIsland } from "@/components/kokonutui/status-island";
import { type BankrollState, reloadBankroll, useBankroll } from "@/components/shell/bankroll-store";
import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { Skeleton } from "@/components/ui/skeleton";

// Trust boundary: the API answers { success: false, error } on failure, so anything off-shape is an error.
const Quota = z.object({
  success: z.literal(true),
  used: z.number(),
  limit: z.number(),
  remaining: z.number(),
  fromHeaders: z.boolean(),
});

/** Below this share of the daily quota left, the island warns. */
const LOW_QUOTA_SHARE = 0.2;

type Load<T> = { state: "loading" } | { state: "ok"; data: T } | { state: "error" };

/** Read-only GET; `retry` refetches. */
function useGet<T>(url: string, schema: z.ZodMiniType<T>) {
  const [res, setRes] = useState<Load<T>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        const parsed = schema.safeParse(json);
        setRes(parsed.success ? { state: "ok", data: parsed.data } : { state: "error" });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setRes({ state: "error" });
      });
    return () => ctrl.abort();
  }, [url, schema, attempt]);
  const retry = useCallback(() => {
    setRes({ state: "loading" });
    setAttempt((n) => n + 1);
  }, []);
  return [res, retry] as const;
}

/** API-Football request budget. Never called "cuota" in the UI: in betting, cuota means the odds. */
function quotaTask(quota: Load<z.infer<typeof Quota>>, retry: () => void): IslandTask {
  const base = { id: "quota", label: "API" };
  if (quota.state === "loading") return { ...base, status: "running", detail: "consultando" };
  if (quota.state === "error") return { ...base, status: "error", label: "API sin datos", action: { label: "Reintentar", onClick: retry } };
  // fromHeaders false = today was never synced; the numbers are placeholders and a retry returns the same.
  if (!quota.data.fromHeaders) return { ...base, status: "error", label: "API sin sincronizar hoy" }; // a warning, not a check
  // The number leads the label: on a 390 px header the detail is the part that truncates.
  const label = `API ${quota.data.remaining}/${quota.data.limit}`;
  if (quota.data.remaining <= quota.data.limit * LOW_QUOTA_SHARE) return { ...base, status: "error", label, detail: "quedan pocas consultas" };
  return { ...base, status: "done", label, detail: "consultas libres hoy" };
}

export function SiteHeader() {
  const bankroll = useBankroll();
  const [quota, retryQuota] = useGet("/api/quota", Quota);

  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 md:px-8">
        <Link href="/" className="font-display text-2xl leading-none uppercase">
          <span className="sm:hidden">
            CW<span className="sr-only"> CareWeaPredictions</span>
          </span>
          <span className="hidden sm:inline">
            CareWea<span className="text-muted-foreground">Predictions</span>
          </span>
          {/* Name = what's visible ("CW" or the full name) + this, so voice control can say what it sees. */}
          <span className="sr-only">, inicio</span>
        </Link>
        <BankrollReadout bankroll={bankroll} />
        {/* Flexible fixed-height slot: the island is anchored right and opens leftward/downward over the page.
            The closed pill is capped on phones so it never covers the bankroll; the number leads, so only words truncate. */}
        <div className="relative h-10 min-w-0 flex-1">
          <StatusIsland className="absolute top-1 right-0 [&_button[aria-expanded]]:max-w-44 sm:[&_button[aria-expanded]]:max-w-none" tasks={[quotaTask(quota, retryQuota)]} />
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}

function BankrollReadout({ bankroll }: { bankroll: BankrollState }) {
  return (
    <div className="flex shrink-0 flex-col border-l pl-3 leading-none">
      <span className="text-xs text-muted-foreground">Bankroll</span>
      {bankroll.state === "loading" && <Skeleton aria-label="Cargando bankroll" className="mt-1 h-4 w-20" />}
      {bankroll.state === "error" && (
        <button type="button" onClick={reloadBankroll} aria-label="Bankroll no disponible. Reintentar" className="-my-2 py-2 text-left text-sm underline underline-offset-2">
          <span className="hidden sm:inline">No disponible · </span>Reintentar
        </button>
      )}
      {bankroll.state === "ok" && (
        <>
          {/* NumberFlow's digits are separate nodes: screen readers get the formatted amount instead. */}
          <span className="sr-only">{clp.format(bankroll.total)}</span>
          <NumberFlow aria-hidden="true" value={bankroll.total} locales="es-CL" format={CLP} className="mt-0.5 font-mono text-sm tabular-nums" />
        </>
      )}
    </div>
  );
}

const noop = () => () => {};
/** false during SSR/hydration, true after: the toggler's icon depends on the theme next-themes reads on the client. */
const useMounted = () => useSyncExternalStore(noop, () => true, () => false);

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  if (!mounted) return <span aria-hidden="true" className="size-10 shrink-0 rounded-full border bg-card" />;
  return (
    <AnimatedThemeToggler
      aria-label="Cambiar tema"
      className="grid size-10 shrink-0 place-items-center rounded-full border bg-card text-foreground [&_svg]:size-5"
      theme={resolvedTheme === "light" ? "light" : "dark"}
      onThemeChange={setTheme}
    />
  );
}
