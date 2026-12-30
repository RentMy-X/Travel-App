"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icon";
import { tipHere } from "./TipHost";

/** The bar at the bottom of every screen inside a trip: My Trips (always bottom left; Jesse, Dec 25), Route, Add a tip in the middle, Packing, Trip Settings. */
export default function TripBar({ id }: { id: string }) {
  const path = usePathname();
  const base = `/trips/${id}`;
  const now = path.startsWith(`${base}/pack`) ? "Packing" : path.startsWith(`${base}/details`) || path === `${base}/review` ? "Trip Settings" : "Route"; // the day screens belong to the route
  const tabs: [string, string, IconName][] = [["My Trips", "/", "map"], ["Route", base, "route"], ["Packing", `${base}/pack`, "bag"], ["Trip Settings", `${base}/details`, "info"]];
  // Two halves of the same width keep Tip in the middle; within a half, a longer name gets more room, so that it stays on one line.
  const side = (part: typeof tabs) => (
    <div className="flex min-w-0 flex-1">
      {part.map(([label, href, icon]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
          className={`flex flex-auto flex-col items-center gap-0.5 pt-2.5 text-[13px] font-semibold whitespace-nowrap ${label === now ? "text-sea-dark" : "text-muted"}`}>
          <Icon name={icon} size={24} />{label}
        </Link>
      ))}
    </div>
  );
  return (
    <nav aria-label="Trip" className="fixed inset-x-0 bottom-0 z-[1001] border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex h-[var(--trip-bar-h)] max-w-xl">
        {side(tabs.slice(0, 2))}
        <button type="button" aria-label="Add a tip" onClick={tipHere} className="-mt-3.5 flex flex-none flex-col items-center gap-0.5 text-[13px] font-semibold text-muted">
          <span className="flex size-[50px] items-center justify-center rounded-full bg-ink text-[#facc15] shadow-lg ring-4 ring-white"><Icon name="tip" size={26} /></span>Tip
        </button>
        {side(tabs.slice(2))}
      </div>
    </nav>
  );
}
