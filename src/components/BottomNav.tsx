"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Bottom navigation: My Trips, a big Plan a Trip button in the centre, Settings. */
export default function BottomNav() {
  const path = usePathname();
  if (path.startsWith("/unlock") || path.startsWith("/preview")) return null;
  const tripsOn = path === "/" || (path.startsWith("/trips/") && !path.startsWith("/trips/new"));
  const planOn = path.startsWith("/trips/new");
  const settingsOn = path.startsWith("/settings");
  const side = (on: boolean) => `flex w-20 flex-col items-center gap-0.5 py-2 text-xs font-medium ${on ? "text-sea" : "text-muted"}`;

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
          <span className={`flex size-16 items-center justify-center rounded-full bg-sea text-white shadow-lg ring-4 ring-white ${planOn ? "bg-sea-dark" : ""}`}>
            <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
          </span>
          <span className="text-sm font-bold text-sea">Plan a Trip</span>
        </Link>
        <Link href="/settings" className={side(settingsOn)}>
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
          Settings
        </Link>
      </div>
    </nav>
  );
}
