"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icon";

/** The bar at the bottom of every screen inside a trip: My Trips (always bottom left; Jesse, Dec 25), Route, Packing, Trip details. */
export default function TripBar({ id }: { id: string }) {
  const path = usePathname();
  const base = `/trips/${id}`;
  const now = path === `${base}/pack` ? "Packing" : path === `${base}/details` || path === `${base}/review` ? "Trip details" : "Route"; // the day screens belong to the route
  const tabs: [string, string, IconName][] = [["My Trips", "/", "map"], ["Route", base, "route"], ["Packing", `${base}/pack`, "bag"], ["Trip details", `${base}/details`, "info"]];
  return (
    <nav aria-label="Trip" className="fixed inset-x-0 bottom-0 z-[1001] border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex h-[var(--trip-bar-h)] max-w-xl">
        {tabs.map(([label, href, icon]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 pt-2.5 text-[13px] font-semibold ${label === now ? "text-sea-dark" : "text-muted"}`}>
            <Icon name={icon} size={24} />{label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
