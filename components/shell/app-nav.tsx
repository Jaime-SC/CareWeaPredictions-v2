"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ForwardRefExoticComponent, type HTMLAttributes, type RefAttributes, useEffect, useRef } from "react";
import { spring } from "@/components/motion/tokens";
import { ChartLineIcon } from "@/components/ui/chart-line";
import { Dock, DockIcon } from "@/components/ui/dock";
import { GaugeIcon } from "@/components/ui/gauge";
import { HistoryIcon } from "@/components/ui/history";
import { HomeIcon } from "@/components/ui/home";
import { UsersIcon } from "@/components/ui/users";
import { cn } from "@/lib/utils";

type IconHandle = { startAnimation: () => void; stopAnimation: () => void };
type AnimatedIcon = ForwardRefExoticComponent<HTMLAttributes<HTMLDivElement> & { size?: number } & RefAttributes<IconHandle>>;
type NavItem = { href: string; label: string; short?: string; Icon: AnimatedIcon };

export const NAV: readonly NavItem[] = [
  { href: "/", label: "Inicio", Icon: HomeIcon },
  { href: "/historial", label: "Historial", Icon: HistoryIcon },
  { href: "/stats", label: "Stats", Icon: ChartLineIcon },
  { href: "/salud", label: "Salud del modelo", short: "Salud", Icon: GaugeIcon },
  { href: "/equipos", label: "Equipos", Icon: UsersIcon },
];

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

/** Hover/focus anywhere on the link animates the icon; arriving on the route does too (touch has no hover). */
function useNavIcon(active: boolean) {
  const icon = useRef<IconHandle>(null);
  useEffect(() => {
    if (active) icon.current?.startAnimation();
  }, [active]);
  const start = () => icon.current?.startAnimation();
  const stop = () => icon.current?.stopAnimation();
  return { icon, handlers: { onMouseEnter: start, onMouseLeave: stop, onFocus: start, onBlur: stop } };
}

/** Desktop (≥ md) gets the floating Dock, Android the fixed bottom bar. Only one is rendered visible at a time. */
export function AppNav() {
  const pathname = usePathname();
  return (
    <>
      <nav aria-label="Principal" data-nav="dock" className="pointer-events-none fixed inset-x-0 bottom-5 z-40 hidden justify-center md:flex">
        <Dock className="pointer-events-auto mt-0" iconMagnification={56}>
          {/* Dock only magnifies direct <DockIcon> children, so the map renders them here. */}
          {NAV.map((item) => (
            <DockIcon key={item.href} className="group relative">
              <DockLink item={item} active={isActive(pathname, item.href)} />
            </DockIcon>
          ))}
        </Dock>
      </nav>
      <nav aria-label="Principal" data-nav="bar" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
        <ul className="grid grid-cols-5">
          {NAV.map((item) => (
            <li key={item.href}>
              <BarLink item={item} active={isActive(pathname, item.href)} />
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

function DockLink({ item, active }: { item: NavItem; active: boolean }) {
  const { icon, handlers } = useNavIcon(active);
  const { Icon } = item;
  return (
    <>
      <Link
        href={item.href}
        aria-label={item.label}
        aria-current={active ? "page" : undefined}
        className={cn("grid size-11 place-items-center rounded-full transition-colors", active ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}
        {...handlers}
      >
        <Icon ref={icon} size={22} aria-hidden="true" />
      </Link>
      {/* Active = filled circle + dot under it, not just a color change. */}
      {active && <span aria-hidden="true" className="absolute -bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-foreground" />}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 rounded-md bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground opacity-0 shadow-raised transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
      >
        {item.label}
      </span>
    </>
  );
}

function BarLink({ item, active }: { item: NavItem; active: boolean }) {
  const { icon, handlers } = useNavIcon(active);
  const { Icon } = item;
  return (
    <Link
      href={item.href}
      aria-label={item.short ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-14 flex-col items-center justify-center gap-1 px-1 pt-1.5 pb-1 text-xs leading-none outline-offset-[-2px]",
        active ? "font-semibold text-foreground" : "text-muted-foreground",
      )}
      {...handlers}
    >
      <span className="relative grid h-8 w-14 place-items-center">
        {/* Active = pill behind the icon (slides between tabs) + bold label. */}
        {active && <motion.span layoutId="bar-pill" className="absolute inset-0 rounded-full bg-accent" transition={spring.snappy} />}
        <Icon ref={icon} size={22} aria-hidden="true" className="relative" />
      </span>
      {item.short ?? item.label}
    </Link>
  );
}
