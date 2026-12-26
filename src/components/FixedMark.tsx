"use client";

import { useState } from "react";
import { setFixedDays } from "@/app/actions";
import { useWork } from "@/lib/useWork";

/** The small tick that keeps a place on its days when the route around it changes (Jesse, Dec 26). */
export default function FixedMark({ stayId, place, days, on }: { stayId: number; place: string; days: string; on: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [want, setWant] = useState(on);
  const [pending, start] = useWork();
  const set = (v: boolean) => {
    setWant(v);
    start(async () => {
      setError(null);
      try { const r = await setFixedDays(stayId, v); if (r.error) { setError(r.error); setWant(!v); } } catch { setError("That didn't go through. Try again."); setWant(!v); }
    });
  };
  return (
    <>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] leading-snug">
        <input type="checkbox" className="size-5 shrink-0 accent-sea" checked={want} disabled={pending} onChange={(e) => set(e.target.checked)} />
        <span>I have to be in {place} on {days}</span>
      </label>
      {error && <p className="text-alert">{error}</p>}
    </>
  );
}
