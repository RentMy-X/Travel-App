"use client";

import { useEffect, useState } from "react";

const EVENT = "app:refresh-shown";
/** Call after router.refresh(): makes sure the refreshed page is really shown. */
export const nudge = () => window.dispatchEvent(new Event(EVENT));

/**
 * After a save, Next has the new page ready but React (production builds, Next 15.5) sometimes doesn't draw it until
 * something else on the page changes, so the old values stayed on screen. A few tiny updates after each save bring it out.
 */
export default function Nudge() {
  const [, tick] = useState(0);
  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    const go = () => {
      timers.forEach(clearTimeout);
      timers = [100, 300, 600, 1000, 2000, 4000, 8000, 15000].map((ms) => setTimeout(() => tick((n) => n + 1), ms));
    };
    window.addEventListener(EVENT, go);
    return () => { window.removeEventListener(EVENT, go); timers.forEach(clearTimeout); };
  }, []);
  return null;
}
