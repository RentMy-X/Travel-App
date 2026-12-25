"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useWork } from "@/lib/useWork";
import { acceptOverLimit } from "@/app/actions";
import { stopTown } from "@/lib/stopTown";
import type { FuelStop } from "@/lib/types";
import { Busy } from "./Spinner";

type Town = { name: string; lat: number; lon: number; km: number; fuel?: boolean };

export const sleepHref = (base: string, t: { name: string; lat: number; lon: number; km?: number }) => `${base}/sleep?${new URLSearchParams({ name: t.name, lat: String(t.lat), lon: String(t.lon), ...(t.km ? { km: String(t.km) } : {}) })}`;

/**
 * A day over the limit: one suggested fix (sleep over in a town that splits the day most evenly, both halves within the
 * limit if there is one), and the other ways behind a link. Towns come from the route; fuel stop towns if that fails.
 */
export default function LongDay({ legId, base, routeKm, dayKm, stops, canAccept }: {
  legId: number; base: string; routeKm: number; dayKm: number; stops: FuelStop[]; canAccept: boolean;
}) {
  const [towns, setTowns] = useState<Town[] | null>(null);
  const [pending, start] = useWork();
  useEffect(() => {
    let live = true;
    const fallback = () => stops.filter((s) => s.km <= dayKm).flatMap((s) => { const p = stopTown(s); return p ? [{ ...p, km: s.km, fuel: true }] : []; });
    fetch(`/api/legs/${legId}/towns`, { signal: AbortSignal.timeout(110000) })
      .then(async (r) => { const j = await r.json(); if (live) setTowns(r.ok && j.towns.length ? j.towns : fallback()); })
      .catch(() => live && setTowns(fallback()));
    return () => { live = false; };
  }, [legId, dayKm, stops]);

  const within = (towns ?? []).filter((t) => t.km > 0 && t.km < routeKm);
  const both = within.filter((t) => routeKm - t.km <= dayKm);
  const best = both.length ? both.reduce((a, b) => (Math.abs(b.km - routeKm / 2) < Math.abs(a.km - routeKm / 2) ? b : a)) : within[within.length - 1];

  return (
    <section className="problem">
      <div>
        <h2 className="text-[21px] leading-tight font-bold">{routeKm} km is {routeKm - dayKm} km too long</h2>
        {best && <p className="mt-1 leading-snug">Sleep in {best.name} and it becomes two days of {best.km} km and {routeKm - best.km} km.</p>}
        {towns && !best && <p className="mt-1 leading-snug">Sleep over on the way to make it two days.</p>}
      </div>
      {!towns ? <p className="flex min-h-14 items-center"><Busy>Looking for a town to sleep in…</Busy></p>
        : best ? <Link href={sleepHref(base, best)} className="btn w-full">Add a night in {best.name}</Link>
        : <Link href={`${base}/sleep`} className="btn w-full">Add a night on the way</Link>}
      <div className="flex flex-col items-center">
        {canAccept && (
          <button type="button" className="lnk" disabled={pending} onClick={() => start(() => acceptOverLimit(legId, true))}>
            {pending ? <Busy>Saving…</Busy> : "Keep this long day as it is"}
          </button>
        )}
        <Link href={`${base}/change`} className="lnk">Other ways to fix it</Link>
      </div>
    </section>
  );
}
