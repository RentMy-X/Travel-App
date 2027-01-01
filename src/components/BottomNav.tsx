"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isDoor } from "@/lib/paths";
import Icon from "./Icon";

/** Bottom navigation: My Trips, a big Plan a Trip button in the centre, My Settings. */
export default function BottomNav() {
  const path = usePathname();
  // Inside a trip its own bar (TripBar) takes this place; planning a new one has its own button at the bottom.
  // The questions of the beta test need the room, so that they fit on a small phone.
  if (isDoor(path) || path.startsWith("/preview") || path.startsWith("/trips/") || path.startsWith("/beta-test/")) return null;
  const tripsOn = path === "/";
  const settingsOn = path.startsWith("/settings") || path.startsWith("/admin");
  const side = (on: boolean) => `flex w-20 flex-col items-center gap-0.5 py-2 text-[13px] font-semibold ${on ? "text-sea-dark" : "text-muted"}`;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-[1001] border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex max-w-xl items-end justify-around px-4">
        <Link href="/" className={side(tripsOn)}>
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" /><path d="M9 4v14M15 6v14" />
          </svg>
          My Trips
        </Link>
        <Link href="/trips/new" className="-mt-6 flex flex-col items-center gap-1 pb-2">
          <span className={`flex size-16 items-center justify-center rounded-full bg-sea text-white shadow-lg ring-4 ring-white`}>
            <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
          </span>
          <span className="text-sm font-bold text-sea-dark">Plan a Trip</span>
        </Link>
        <Link href="/settings" className={side(settingsOn)}>
          <Icon name="gear" size={24} />
          My Settings
        </Link>
      </div>
    </nav>
  );
}
