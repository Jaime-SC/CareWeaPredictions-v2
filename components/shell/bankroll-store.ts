"use client";

import { useEffect, useSyncExternalStore } from "react";
import * as z from "zod/mini"; // client bundle: mini tree-shakes; full zod ships every locale (~90 KB gz)

// Trust boundary: the API answers { success: false, error } on failure, so anything off-shape is an error.
// maxRiskSingle is the per-bet cap (0.02 = 2 %); out of range or missing means "use the default".
const Bankroll = z.object({
  success: z.literal(true),
  settings: z.object({ totalBankroll: z.number(), maxRiskSingle: z.catch(z.optional(z.number().check(z.gt(0), z.lte(1))), undefined) }),
});

export type BankrollState = { state: "loading" } | { state: "ok"; total: number; maxRisk?: number } | { state: "error" };

/** One bankroll for the whole page: the header shows it, the bet sheet reads it and sets it after a debit. */
let current: BankrollState = { state: "loading" };
let seq = 0;
let started = false;
const listeners = new Set<() => void>();

function emit(next: BankrollState) {
  current = next;
  for (const fn of listeners) fn();
}

/** Read-only GET /api/bankroll. A newer write or reload wins over an older response still in flight. */
export function reloadBankroll() {
  const mine = ++seq;
  emit({ state: "loading" });
  fetch("/api/bankroll", { cache: "no-store" })
    .then((r) => r.json())
    .then((json) => {
      const parsed = Bankroll.safeParse(json);
      if (mine === seq) emit(parsed.success ? { state: "ok", total: parsed.data.settings.totalBankroll, maxRisk: parsed.data.settings.maxRiskSingle } : { state: "error" });
    })
    .catch(() => mine === seq && emit({ state: "error" }));
}

/** The server already returns the new total after a debit or refund: no second GET. The cap doesn't change. */
export function setBankroll(total: number) {
  seq++;
  emit({ state: "ok", total, maxRisk: current.state === "ok" ? current.maxRisk : undefined });
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const LOADING: BankrollState = { state: "loading" };

export function useBankroll(): BankrollState {
  const state = useSyncExternalStore(subscribe, () => current, () => LOADING);
  useEffect(() => {
    if (!started) {
      started = true;
      reloadBankroll();
    }
  }, []);
  return state;
}
