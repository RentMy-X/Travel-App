"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import Icon, { type IconName } from "./Icon";
import { tipHere } from "./TipHost";

/** The bar at the bottom of every screen inside a trip: My Trips (always bottom left; Jesse, Dec 25), Route, Add a tip in the middle, Packing, Trip details. */
export default function TripBar({ id }: { id: string }) {
  const path = usePathname();
  const base = `/trips/${id}`;
  const now = path.startsWith(`${base}/pack`) ? "Packing" : path.startsWith(`${base}/details`) || path === `${base}/review` ? "Trip details" : "Route"; // the day screens belong to the route
  const tabs: [string, string, IconName][] = [["My Trips", "/", "map"], ["Route", base, "route"], ["Packing", `${base}/pack`, "bag"], ["Trip details", `${base}/details`, "info"]];
  return (
    <nav aria-label="Trip" className="fixed inset-x-0 bottom-0 z-[1001] border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex h-[var(--trip-bar-h)] max-w-xl">
        {tabs.map(([label, href, icon], i) => (
          <Fragment key={href}>
          {i === 2 && (
            <button type="button" aria-label="Add a tip" onClick={tipHere} className="-mt-3.5 flex flex-1 flex-col items-center gap-0.5 text-[13px] font-semibold text-muted">
              <span className="flex size-[50px] items-center justify-center rounded-full bg-ink text-[#facc15] shadow-lg ring-4 ring-white"><Icon name="tip" size={26} /></span>Tip
            </button>
          )}
          <Link href={href} aria-current={path === href ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 pt-2.5 text-[13px] font-semibold ${label === now ? "text-sea-dark" : "text-muted"}`}>
            <Icon name={icon} size={24} />{label}
          </Link>
          </Fragment>
        ))}
      </div>
    </nav>
  );
}
