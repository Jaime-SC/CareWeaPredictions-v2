"use client";

import Link from "next/link";
import { createContext, use, useId, useRef, useState } from "react";
import { type BetInput, recordSafeBet, type RecordResult, unlockWrites } from "@/app/actions";
import type { SafePick } from "@/app/_server/source";
import { clp, odds as oddsFmt, signedPct } from "@/components/format";
import SlideToConfirm from "@/components/kokonutui/slide-to-confirm";
import WheelPicker from "@/components/kokonutui/wheel-picker";
import { expectedValue, fairOdds } from "@/components/picks/pick-math";
import { ProbabilityBar } from "@/components/probability-bar";
import { reloadBankroll, setBankroll, useBankroll } from "@/components/shell/bankroll-store";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DEFAULT_BANKROLL_SETTINGS } from "@/lib/bankroll-settings";
import { calculateSingleStake } from "@/lib/stake-engine";

const STEPS = [500, 1000, 2000, 3000, 5000, 7500, 10_000, 15_000, 20_000, 30_000, 50_000];
/** Without a bankroll there is no 2 % to check against: the wheel stops here. */
const UNKNOWN_BANKROLL_CAP = 5000;

const RegisterContext = createContext<(pick: SafePick) => void>(() => {});

/**
 * One bet sheet per page, outside the pick cards: registering re-renders the server list
 * (the card turns into "Registrada") and the open sheet must survive that.
 */
export function RegisterProvider({ date, unlocked, pickCount, children }: { date: string; unlocked: boolean; pickCount: number; children: React.ReactNode }) {
  const [pick, setPick] = useState<SafePick | null>(null);
  const [open, setOpen] = useState(false);
  const busyRef = useRef(false);
  // No DialogTrigger here (the sheet lives outside the cards), so Radix has nowhere to return focus: keep the opener.
  const opener = useRef<HTMLElement | null>(null);
  const show = (p: SafePick) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPick(p);
    setOpen(true);
  };
  return (
    <RegisterContext value={show}>
      {children}
      <Dialog open={open} onOpenChange={(next) => !busyRef.current && setOpen(next)}>
        {pick && (
          <DialogContent
            onCloseAutoFocus={(e) => {
              // After a registration the card re-renders and its button is gone: then Radix's default applies.
              if (opener.current?.isConnected) {
                e.preventDefault();
                opener.current.focus();
              }
            }}
            // Bottom sheet on phones, centered dialog from md.
            className="top-auto bottom-0 left-0 max-w-none translate-x-0 translate-y-0 gap-0 rounded-t-2xl rounded-b-none border bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:max-w-none md:top-1/2 md:bottom-auto md:left-1/2 md:max-w-md md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:p-7"
          >
            <BetSheet key={`${pick.matchId}:${pick.market}`} pick={pick} date={date} unlocked={unlocked} pickCount={pickCount} busyRef={busyRef} onClose={() => setOpen(false)} />
          </DialogContent>
        )}
      </Dialog>
    </RegisterContext>
  );
}

export function RegisterButton({ pick, primary = false }: { pick: SafePick; primary?: boolean }) {
  const open = use(RegisterContext);
  // The UI brakes before it pushes: a pick without value (or without real odds to have value against) never gets the red CTA.
  const noValue = expectedValue(pick) <= 0 || fairOdds(pick);
  return (
    <Button className="h-11 px-5" variant={noValue ? "ghost" : primary ? "default" : "outline"} onClick={() => open(pick)} aria-label={`Registrar apuesta: ${pick.marketLabel}, ${pick.matchLabel}`}>
      Registrar apuesta
    </Button>
  );
}

function BetSheet({
  pick,
  date,
  unlocked: initiallyUnlocked,
  pickCount,
  busyRef,
  onClose,
}: {
  pick: SafePick;
  date: string;
  unlocked: boolean;
  pickCount: number;
  busyRef: React.RefObject<boolean>;
  onClose: () => void;
}) {
  const bankroll = useBankroll();
  const total = bankroll.state === "ok" ? bankroll.total : null;
  // The bankroll row's own cap (GET /api/bankroll); the default only while it hasn't loaded or is off-shape.
  const maxRisk = (bankroll.state === "ok" && bankroll.maxRisk) || DEFAULT_BANKROLL_SETTINGS.maxRiskSingle;
  const capLabel = `${new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 }).format(maxRisk * 100)} %`; // "2 %", as the copy writes it
  // Estimated odds come from the model itself: Kelly would size a bet on an edge that is not there.
  const suggestion = total === null ? null : fairOdds(pick) ? 0 : calculateSingleStake(total, pick.modelProbability, pick.odds, { pickCount, maxRiskSingle: maxRisk }).amountCLP;
  const [unlocked, setUnlocked] = useState(initiallyUnlocked);
  const [chosen, setChosen] = useState<number | null>(null);
  // Frozen while sending and after: the new bankroll would otherwise move the suggestion under it.
  const [sent, setSent] = useState<number | null>(null);
  const stake = sent ?? chosen ?? (suggestion || STEPS[1]);
  const [phase, setPhase] = useState<"idle" | "busy" | "done">("idle");
  const [via, setVia] = useState<"slide" | "button">("slide");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<RecordResult, { ok: true }> | null>(null);
  const stakeId = useId();

  const invalid = !Number.isInteger(stake) || stake <= 0;
  const short = total !== null && stake > total;
  const risky = total !== null && stake > total * maxRisk;
  const blocked = invalid || short || phase !== "idle";

  // Rejecting sends the slide's thumb back to the start.
  async function submit(from: "slide" | "button") {
    if (busyRef.current || blocked) throw new Error("blocked"); // the double-submit guard: one request at a time
    busyRef.current = true;
    setSent(stake);
    setVia(from);
    setPhase("busy");
    setError(null);
    try {
      const input: BetInput = {
        date,
        stakeCLP: stake,
        pick: {
          matchId: pick.matchId,
          matchLabel: pick.matchLabel,
          leagueName: pick.leagueName,
          leagueId: pick.leagueId,
          kickoff: pick.kickoff,
          market: pick.market,
          marketLabel: pick.marketLabel,
          odds: pick.odds,
          modelProbability: pick.modelProbability,
        },
      };
      const res = await recordSafeBet(input).catch((): RecordResult => ({ ok: false, error: "Sin conexión con el servidor. No se registró nada." }));
      if (res.bankroll !== undefined) setBankroll(res.bankroll);
      if (!res.ok) {
        if (res.locked) setUnlocked(false);
        setError(res.error);
        setSent(null);
        setPhase("idle");
        throw new Error(res.error);
      }
      setResult(res);
      setPhase("done");
    } finally {
      busyRef.current = false;
    }
  }

  if (!unlocked) return <Unlock onUnlocked={() => setUnlocked(true)} pick={pick} />;

  // The wheel offers clean steps, the suggestion and whatever was typed, never more than the bankroll.
  const options = [...new Set([...STEPS, suggestion ?? 0, stake])]
    .filter((v) => v > 0 && (v <= (total ?? UNKNOWN_BANKROLL_CAP) || v === stake))
    .sort((a, b) => a - b)
    .map((v) => ({ value: String(v), label: clp.format(v) }));

  return (
    <>
      <DialogTitle className="pr-8 font-display text-display-sm leading-none uppercase">Registrar apuesta</DialogTitle>
      <DialogDescription className="mt-2">
        {pick.marketLabel} · {pick.matchLabel}
      </DialogDescription>
      {!result && (
        <>
          <ProbabilityBar compact model={pick.modelProbability} odds={pick.odds} className="mt-4" />
          <p className="mt-3 flex flex-wrap gap-2">
            {fairOdds(pick) ? (
              <StatusBadge kind="void">Cuota estimada: sin value real</StatusBadge>
            ) : expectedValue(pick) <= 0 ? (
              <StatusBadge kind="risk">Sin value: Kelly sugiere no apostar</StatusBadge>
            ) : (
              <StatusBadge kind="value">Value {signedPct.format(expectedValue(pick))}</StatusBadge>
            )}
          </p>
        </>
      )}

      {result ? (
        <div className="mt-5 space-y-3" aria-live="polite">
          <StatusBadge kind={result.duplicate ? "void" : "pending"}>{result.duplicate ? "Ya estaba registrada" : "Registrada · pendiente"}</StatusBadge>
          <p className="text-pretty">
            {result.duplicate
              ? "Esta apuesta ya estaba en el historial. No se descontó nada."
              : `Se descontaron ${clp.format(stake)}. Bankroll: ${clp.format(result.bankroll)}.`}
          </p>
          <div className="flex gap-2 pt-2">
            <Button className="h-11 flex-1" variant="outline" onClick={onClose}>
              Cerrar
            </Button>
            <Button asChild className="h-11 flex-1" variant="secondary">
              <Link href="/historial">Ver historial</Link>
            </Button>
          </div>
        </div>
      ) : (
        <>
          <dl className="mt-5 grid grid-cols-3 gap-3">
            {[
              ["Cuota", oddsFmt.format(pick.odds)],
              ["Stake", clp.format(stake)],
              ["Pago potencial", invalid ? "—" : clp.format(Math.round(stake * pick.odds))],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="mt-1 font-mono text-lg tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-5">
            <label htmlFor={stakeId} className="text-sm font-medium">
              Stake (CLP)
            </label>
            {/* Desktop: a plain number field. Phones: the wheel, which also answers to the arrow keys. */}
            <input
              id={stakeId}
              type="number"
              inputMode="numeric"
              min={1}
              step={100}
              value={Number.isFinite(stake) ? stake : ""}
              onChange={(e) => setChosen(e.target.value === "" ? Number.NaN : Number(e.target.value))}
              disabled={phase !== "idle"}
              aria-invalid={invalid || short}
              aria-describedby={`${stakeId}-hint`}
              className="mt-2 hidden h-11 w-full rounded-lg border bg-background px-3 font-mono tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-risk md:block"
            />
            <WheelPicker
              className="mt-2 md:hidden"
              label="Stake"
              value={{ stake: String(stake) }}
              onValueChange={(v) => setChosen(Number(v.stake))}
              columns={[{ id: "stake", label: "Stake", options, className: "w-36" }]}
            />
            <div id={`${stakeId}-hint`} aria-live="polite" className="mt-2 space-y-2 text-sm text-muted-foreground">
              {suggestion !== null && (
                <p>
                  {suggestion > 0 ? (
                    <>
                      Sugerido <span className="font-mono text-foreground tabular-nums">{clp.format(suggestion)}</span> (Kelly 25 %, tope {capLabel} del bankroll).
                      Kelly calcula el stake según la ventaja; se apuesta un cuarto de lo que pide para aguantar las rachas.
                    </>
                  ) : (
                    fairOdds(pick) ? "Sin cuota real: Kelly no aplica." : "Sin value esperado: Kelly sugiere no apostar."
                  )}
                </p>
              )}
              {bankroll.state === "error" && (
                <p className="flex flex-wrap items-center gap-2">
                  <StatusBadge kind="risk">Sin bankroll: no se puede calcular el {capLabel}</StatusBadge>
                  <button type="button" onClick={reloadBankroll} className="underline underline-offset-2">
                    Reintentar
                  </button>
                </p>
              )}
              {invalid && <p className="text-risk">El stake debe ser un monto entero mayor a 0.</p>}
              {short && <p className="text-risk">El bankroll no alcanza para ese stake.</p>}
              {risky && !short && <StatusBadge kind="risk">Sobre el {capLabel} del bankroll</StatusBadge>}
            </div>
          </div>

          <SlideToConfirm
            className="mt-6 max-w-none"
            label={invalid ? "Indica un stake" : `Desliza para registrar ${clp.format(stake)}`}
            confirmingLabel="Registrando"
            doneLabel="Apuesta registrada"
            resetAfter={null}
            disabled={invalid || short || (phase !== "idle" && via === "button")}
            onConfirm={() => submit("slide")}
          />
          {/* WCAG 2.5.7: dragging needs a single-pointer alternative. The thumb also confirms with Enter. */}
          <Button
            variant="ghost"
            className="mt-2 h-11 w-full text-muted-foreground"
            disabled={blocked}
            onClick={() => submit("button").catch(() => {})}
          >
            {phase === "busy" && via === "button" ? "Registrando…" : "Registrar sin deslizar"}
          </Button>
          <p role="status" className="min-h-5 text-sm text-risk">
            {error}
          </p>
        </>
      )}
    </>
  );
}

function Unlock({ pick, onUnlocked }: { pick: SafePick; onUnlocked: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const id = useId();
  return (
    <>
      <DialogTitle className="pr-8 text-xl font-semibold">Código de escritura</DialogTitle>
      <DialogDescription className="mt-1 text-pretty">
        Registrar {pick.marketLabel} escribe en la base de datos. Ingresa el código una vez en este dispositivo.
      </DialogDescription>
      <form
        className="mt-5 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (pending) return;
          setPending(true);
          setError(null);
          const code = String(new FormData(e.currentTarget).get("code") ?? "");
          const res = await unlockWrites(code).catch(() => ({ ok: false as const, error: "Sin conexión con el servidor." }));
          setPending(false);
          if (res.ok) onUnlocked();
          else setError(res.error);
        }}
      >
        <label htmlFor={id} className="text-sm font-medium">
          Código
        </label>
        <input
          id={id}
          name="code"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={!!error}
          aria-describedby={`${id}-error`}
          className="h-11 w-full rounded-lg border bg-background px-3 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-risk"
        />
        <p id={`${id}-error`} role="status" className="min-h-5 text-sm text-risk">
          {error}
        </p>
        <Button type="submit" className="h-11 w-full" disabled={pending}>
          {pending ? "Comprobando…" : "Desbloquear"}
        </Button>
      </form>
    </>
  );
}
