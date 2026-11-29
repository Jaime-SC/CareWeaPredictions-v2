"use client";

import { CalendarDays } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import WheelPicker from "@/components/kokonutui/wheel-picker";
import { cn } from "@/lib/utils";

export type Filters = { fecha: string; pais?: string; liga?: string };
type Option = { value: string; label: string };
export type LeagueGroup = { country: string; leagues: { id: number; name: string }[] };

const selectClass =
  "h-11 w-full min-w-0 rounded-lg border bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * Date, country and league live in the URL (?fecha=&pais=&liga=), so a filtered view can be shared
 * and the back button undoes a change. Dates: the Wheel Picker on phones, a segmented group from md.
 */
export function PickFilters({ dates, groups, current }: { dates: Option[]; groups: LeagueGroup[]; current: Filters }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [wheelOpen, setWheelOpen] = useState(false);
  const id = useId();

  const go = (patch: Partial<Filters>) => {
    const next = { ...current, ...patch };
    const params = new URLSearchParams();
    if (next.fecha !== dates[0].value) params.set("fecha", next.fecha);
    if (next.pais) params.set("pais", next.pais);
    if (next.liga) params.set("liga", next.liga);
    start(() => router.push(params.size ? `/?${params}` : "/", { scroll: false }));
  };

  const dayLabel = dates.find((d) => d.value === current.fecha)?.label ?? dates[0].label;
  const shown = current.pais ? groups.filter((g) => g.country === current.pais) : groups;

  return (
    <div role="search" aria-label="Filtrar picks" aria-busy={pending} className="mt-6 grid gap-3 md:flex md:flex-wrap md:items-end">
      <fieldset className="hidden md:block">
        <legend className="mb-1.5 text-xs text-muted-foreground">Fecha</legend>
        <div className="flex rounded-lg border bg-card p-1">
          {dates.map((d) => (
            <label
              key={d.value}
              className={cn(
                "grid h-9 cursor-pointer place-items-center rounded-md px-3 text-sm transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                d.value === current.fecha ? "bg-accent font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <input type="radio" name={`${id}-fecha`} value={d.value} checked={d.value === current.fecha} onChange={() => go({ fecha: d.value })} className="sr-only" />
              {d.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="md:hidden">
        <button
          type="button"
          aria-expanded={wheelOpen}
          aria-controls={`${id}-wheel`}
          onClick={() => setWheelOpen((o) => !o)}
          className="flex h-11 w-full items-center gap-2 rounded-lg border bg-card px-3 text-sm"
        >
          <CalendarDays aria-hidden="true" className="size-4 text-muted-foreground" />
          <span className="text-muted-foreground">Fecha</span>
          <span className="ml-auto font-medium">{dayLabel}</span>
        </button>
        {wheelOpen && (
          <div id={`${id}-wheel`} className="mt-2 grid place-items-center rounded-lg border bg-card py-2">
            <WheelPicker
              label="Fecha"
              value={{ fecha: current.fecha }}
              onValueChange={(v) => go({ fecha: v.fecha })}
              columns={[{ id: "fecha", label: "Fecha", options: dates, className: "w-44" }]}
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:flex">
        <label className="grid gap-1.5 text-xs text-muted-foreground">
          País o torneo
          <select className={cn(selectClass, "text-foreground md:w-48")} value={current.pais ?? ""} onChange={(e) => go({ pais: e.target.value || undefined, liga: undefined })}>
            <option value="">Todos</option>
            {groups.map((g) => (
              <option key={g.country} value={g.country}>
                {g.country}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs text-muted-foreground">
          Liga
          <select className={cn(selectClass, "text-foreground md:w-60")} value={current.liga ?? ""} onChange={(e) => go({ liga: e.target.value || undefined })}>
            <option value="">{current.pais ? `Todas (${current.pais})` : "Todas"}</option>
            {shown.map((g) => (
              <optgroup key={g.country} label={g.country}>
                {g.leagues.map((l) => (
                  <option key={l.id} value={String(l.id)}>
                    {l.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
