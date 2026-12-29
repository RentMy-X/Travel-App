"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { setHost } from "@/lib/working";
import { nudge } from "./Nudge";
import { Busy } from "./Spinner";

const GIVE_UP = 60_000; // a screen that never came: don't turn for ever

/**
 * Shows that the app is working, from the tap until it is done: a ring on the link or button that was tapped (see
 * [data-working] in globals.css), or a small box when that is gone from the screen. A button with a spinner of its own
 * keeps that one. While a screen is on its way, a second tap on the same link does nothing. Mounted once in the layout.
 */
export default function Working() {
  const path = usePathname(), search = useSearchParams().toString();
  const [box, setBox] = useState(false);
  const tapped = useRef<HTMLElement | null>(null), marked = useRef<HTMLElement | null>(null);
  const works = useRef(0), goes = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const draw = useCallback(() => {
    if (marked.current) { delete marked.current.dataset.working; marked.current = null; }
    const on = goes.current || works.current > 0, el = tapped.current;
    if (on && el?.isConnected) {
      el.dataset.working = getComputedStyle(el).position === "static" ? "static" : "";
      marked.current = el;
    }
    setBox(on && !el?.isConnected);
  }, []);
  const arrived = useCallback(() => { clearTimeout(timer.current); goes.current = false; draw(); }, [draw]);
  const go = useCallback((href: string) => {
    const to = new URL(href, location.href);
    if (to.pathname === location.pathname && to.search === location.search) return;
    goes.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(arrived, GIVE_UP);
    draw();
    nudge(); // now and then the next screen was ready but not drawn, and the tap seemed to do nothing (seen in the tests, Dec 29)
  }, [arrived, draw]);

  // The new screen is there.
  useEffect(() => { arrived(); }, [path, search, arrived]);

  useEffect(() => {
    setHost({ go, work: (on) => { works.current = Math.max(0, works.current + (on ? 1 : -1)); draw(); } });
    const tap = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>("a, button, label");
      if (!el) return;
      const link = el instanceof HTMLAnchorElement ? el : null;
      const leaves = link && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !link.target && !link.hasAttribute("download") && link.origin === location.origin;
      if (link && !leaves) return;
      if (leaves && goes.current && marked.current === el) { e.preventDefault(); e.stopPropagation(); return; }
      tapped.current = el;
      if (leaves) go(link.href);
    };
    // Back in the app from another one, or the phone's own back button: nothing is on its way any more.
    window.addEventListener("click", tap, true);
    window.addEventListener("pageshow", arrived);
    window.addEventListener("popstate", arrived);
    return () => { setHost(null); window.removeEventListener("click", tap, true); window.removeEventListener("pageshow", arrived); window.removeEventListener("popstate", arrived); clearTimeout(timer.current); };
  }, [go, draw, arrived]);

  if (!box) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[40dvh] z-[1900] flex justify-center">
      <p className="rounded-2xl border border-line bg-white px-5 py-4 text-[17px] font-semibold shadow-xl"><Busy>One moment…</Busy></p>
    </div>
  );
}
