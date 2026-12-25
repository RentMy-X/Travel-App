"use client";

import { nudge } from "./Nudge";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { planLeg } from "@/lib/planClient";
import { Busy } from "@/components/Spinner";

/**
 * Plans unplanned days by itself, one at a time, whenever the page shows some (on opening, and after
 * any change to the days). Each day appears as soon as it is done. A day that failed is tried again on the next visit, 15 s apart.
 */
export default function AutoPlan({ days }: { days: { id: number; label: string; sig: string; failed?: boolean }[] }) {
  const router = useRouter();
  // Each version of a day is tried once: a day that changes again (new end, new via points) is planned again.
  const tried = useRef(new Set<string>());
  // Days as the page shows them now, so a day changed while others are being planned is seen straight away.
  const latest = useRef(days);
  latest.current = days;
  // Days present when the page opened; any other day was just changed by the rider and goes first (Jesse, Dec 23).
  const first = useRef(new Set(days.map((d) => d.sig)));
  const running = useRef(false);
  const [now, setNow] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const key = days.map((d) => d.sig).join("|");

  useEffect(() => {
    if (running.current) return;
    running.current = true;
    (async () => {
      let did = false;
      for (;;) {
        const todo = latest.current.filter((d) => !tried.current.has(d.sig));
        // Order: just changed, then not tried before, then days that failed before (servers busy; spaced out).
        const rank = (d: (typeof todo)[number]) => (!first.current.has(d.sig) ? 0 : d.failed ? 2 : 1);
        const d = todo.sort((a, b) => rank(a) - rank(b))[0];
        if (!d) break;
        tried.current.add(d.sig);
        if (rank(d) === 2) await new Promise((r) => setTimeout(r, 15000));
        setNow(d.label);
        await planLeg(d.id, true);
        did = true;
        router.refresh(); nudge();
      }
      setNow(null);
      running.current = false;
      if (did) setRound((r) => r + 1); // pick up days that changed during the last step
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, round]);

  if (!now) return null;
  return <p className="muted text-sm"><Busy>Planning {now}…</Busy></p>;
}
