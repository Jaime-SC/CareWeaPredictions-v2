"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";

const DEBOUNCE_MS = 350;
const urlFor = (q: string) => (q ? `/equipos?q=${encodeURIComponent(q)}` : "/equipos");

/**
 * The query lives in ?q= so Back undoes a search. Typing pushes one entry per pause, not per key.
 * A plain GET form underneath, so Enter works before hydration too.
 */
export function TeamSearch({ q }: { q: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [value, setValue] = useState(q);
  // What this box last sent. When the URL moves to anything else (Back, a link), the box follows it.
  const [sent, setSent] = useState(q);
  const [seen, setSeen] = useState(q);
  const id = useId();

  if (q !== seen) {
    setSeen(q);
    if (q !== sent) {
      setValue(q);
      setSent(q);
    }
  }

  const go = (next: string) => {
    setSent(next);
    start(() => router.push(urlFor(next), { scroll: false }));
  };

  useEffect(() => {
    const next = value.trim();
    if (next === sent) return;
    const t = setTimeout(() => go(next), DEBOUNCE_MS);
    return () => clearTimeout(t);
    // `go` is recreated every render; the timer only cares about the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, sent]);

  return (
    <form
      role="search"
      action="/equipos"
      aria-busy={pending}
      className="mt-6"
      onSubmit={(e) => {
        e.preventDefault();
        go(value.trim());
      }}
    >
      <label htmlFor={id} className="text-xs text-muted-foreground">
        Buscar equipo
      </label>
      <div className="relative mt-1.5 md:max-w-md">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          id={id}
          name="q"
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={60} // the page reads at most 60: a longer query would be cut under the cursor
          placeholder="Colo-Colo, Madrid…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-11 w-full rounded-lg border bg-card pr-3 pl-9 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>
    </form>
  );
}
