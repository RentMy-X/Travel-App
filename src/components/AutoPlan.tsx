"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { planLeg } from "@/lib/planClient";
import { Busy } from "@/components/Spinner";

/**
 * Plans unplanned days by itself, one at a time, whenever the page shows some (on opening, and after
 * any change to the days). Each day appears as soon as it is done. A day that fails keeps its error and its button.
 */
export default function AutoPlan({ days }: { days: { id: number; label: string; sig: string }[] }) {
  const router = useRouter();
  // Each version of a day is tried once: a day that changes again (new end, new via points) is planned again.
  const tried = useRef(new Set<string>());
  const running = useRef(false);
  const [now, setNow] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const key = days.map((d) => d.sig).join("|");

  useEffect(() => {
    if (running.current) return;
    const todo = days.filter((d) => !tried.current.has(d.sig));
    if (!todo.length) return;
    running.current = true;
    (async () => {
      for (const d of todo) {
        tried.current.add(d.sig);
        setNow(d.label);
        await planLeg(d.id);
        router.refresh();
      }
      setNow(null);
      running.current = false;
      setRound((r) => r + 1); // pick up days that changed while this round was running
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, round]);

  if (!now) return null;
  return <p className="muted text-sm"><Busy>Planning {now}…</Busy></p>;
}
