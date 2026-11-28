import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { dataSource } from "@/app/_server/source";
import { EmptyState } from "@/components/empty-screen";
import { ErrorState } from "@/components/error-state";
import { civilDay, clp, kickoffAt, odds as oddsFmt, pct } from "@/components/format";
import { PnlChart } from "@/components/history/pnl-chart";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { HistoryBet } from "@/lib/history-tracker";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Historial" };

/** What a ticket did to the bankroll. Pending tickets have not done anything yet. */
const profit = (t: HistoryBet) => (t.status === "won" ? t.potentialReturn - t.stakeCLP : t.status === "lost" ? -t.stakeCLP : 0);
const signedClp = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${clp.format(Math.abs(n))}`;

export default function Page() {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-10">
      <h1 className="font-display text-display uppercase">Historial</h1>
      <Suspense fallback={<HistorySkeleton />}>
        <History />
      </Suspense>
    </main>
  );
}

async function History() {
  await connection(); // live data: never prerender it at build time (that would read Neon during `next build`)
  let tickets: HistoryBet[];
  try {
    tickets = await (await dataSource()).history();
  } catch (error) {
    console.error("[historial]", error);
    return <ErrorState className="mt-6" title="No se pudo cargar el historial" note="La base de datos no respondió. Tus apuestas siguen guardadas." />;
  }

  if (tickets.length === 0) {
    return (
      <EmptyState className="mt-6" empty="Sin apuestas registradas" note="Cuando registres un pick, aparece aquí con su resultado.">
        <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-5 h-11 px-5" })}>
          Ver picks del día
        </Link>
      </EmptyState>
    );
  }

  const settled = tickets.filter((t) => t.status !== "pending");
  const won = settled.filter((t) => t.status === "won").length;
  const lost = settled.filter((t) => t.status === "lost").length;
  const net = settled.reduce((acc, t) => acc + profit(t), 0);
  const staked = settled.reduce((acc, t) => acc + (t.status === "void" ? 0 : t.stakeCLP), 0);
  const pending = tickets.length - settled.length;

  // One point per settled day, oldest first: the running P&L.
  const byDay = new Map<string, number>();
  for (const t of [...settled].sort((a, b) => a.date.localeCompare(b.date))) byDay.set(t.date, (byDay.get(t.date) ?? 0) + profit(t));
  let running = 0;
  const points = [...byDay].map(([date, delta]) => ({ date, pnl: (running += delta) }));

  // listTicketsAsHistory already sorts newest first.
  const days = Map.groupBy(tickets, (t) => t.date);

  return (
    <>
      <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Ganancia neta", signedClp(net), net > 0 ? "text-won" : net < 0 ? "text-lost" : ""],
          ["Apostado (liquidado)", clp.format(staked), ""],
          ["Acierto", won + lost > 0 ? pct.format(won / (won + lost)) : "—", ""],
          ["Pendientes", String(pending), ""],
        ].map(([k, v, tone]) => (
          <div key={k} className="rounded-2xl border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className={cn("mt-1 font-mono text-xl tabular-nums md:text-2xl", tone)}>{v}</dd>
          </div>
        ))}
      </dl>

      <figure className="mt-4 rounded-2xl border bg-card p-4">
        <figcaption className="text-sm font-medium">Ganancia acumulada (CLP)</figcaption>
        {points.length >= 2 ? (
          <PnlChart points={points} />
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">La curva aparece con dos días liquidados.</p>
        )}
      </figure>

      {[...days].map(([date, list]) => (
        <section key={date} aria-labelledby={`dia-${date}`} className="mt-10">
          <h2 id={`dia-${date}`} className="flex items-baseline gap-3 border-b pb-2 text-lg font-semibold">
            {civilDay(date).replace(/^./, (c) => c.toUpperCase())}
            <span className="font-mono text-sm font-normal text-muted-foreground tabular-nums">{list.length}</span>
          </h2>
          <ul className="mt-3 space-y-3">
            {list.map((t) => (
              <TicketRow key={t.id} ticket={t} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function TicketRow({ ticket: t }: { ticket: HistoryBet }) {
  const combinada = t.legs.length > 1;
  // The v1 crons settle at the end of the match; here we only show what they wrote.
  const result =
    t.status === "won"
      ? signedClp(t.potentialReturn - t.stakeCLP)
      : t.status === "lost"
        ? signedClp(-t.stakeCLP)
        : t.status === "void"
          ? "Stake devuelto"
          : `Paga ${clp.format(t.potentialReturn)}`;
  return (
    <li className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-[1fr_auto] md:items-center md:p-5">
      <div className="min-w-0">
        {combinada && <p className="text-sm text-muted-foreground">Combinada · {t.legs.length} selecciones (v1)</p>}
        <ul className="space-y-1">
          {t.legs.map((l, i) => (
            <li key={`${l.matchId}-${i}`}>
              <p className="font-semibold text-pretty">
                {l.matchLabel}
                {l.finalScore && <span className="ml-2 font-mono font-normal text-muted-foreground tabular-nums">{l.finalScore.replace(/\s*-\s*/, "–")}</span>}
              </p>
              <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                <span>{l.marketLabel}</span>
                <span className="font-mono tabular-nums">
                  <span className="sr-only">cuota </span>
                  {oddsFmt.format(l.odds)}
                </span>
                {t.status === "pending" && <span className="font-mono tabular-nums">{kickoffAt(l.kickoff)}</span>}
              </p>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:justify-end">
        <p className="font-mono text-sm text-muted-foreground tabular-nums">
          Stake {clp.format(t.stakeCLP)}
          {combinada && <> · cuota {oddsFmt.format(t.totalOdds)}</>}
        </p>
        <p className={cn("font-mono tabular-nums", t.status === "won" && "text-won", t.status === "lost" && "text-lost")}>{result}</p>
        <StatusBadge kind={t.status} />
      </div>
    </li>
  );
}

function HistorySkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando historial">
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[4.75rem] rounded-2xl md:h-[5.25rem]" />
        ))}
      </div>
      <Skeleton className="mt-4 h-80 rounded-2xl" />
      <Skeleton className="mt-10 h-7 w-40" />
      <div className="mt-3 space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
