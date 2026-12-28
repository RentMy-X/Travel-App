"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useWork } from "@/lib/useWork";
import { acceptOverLimit, setTwisty } from "@/app/actions";
import { stopTown } from "@/lib/stopTown";
import { HOURS_SLACK, hoursText } from "@/lib/limits";
import type { FuelStop } from "@/lib/types";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";

type Town = { name: string; lat: number; lon: number; km: number; fuel?: boolean };

export const sleepHref = (base: string, t: { name: string; lat: number; lon: number; km?: number }) => `${base}/sleep?${new URLSearchParams({ name: t.name, lat: String(t.lat), lon: String(t.lon), ...(t.km ? { km: String(t.km) } : {}) })}`;

/**
 * A day over the limit: one suggested fix (sleep over in a town that splits the day most evenly, both halves within the
 * limit if there is one), and the other ways behind a link. Towns come from the route; fuel stop towns if that fails.
 */
export default function LongDay({ legId, base, routeKm, dayKm, stops, canAccept, leisurely, longKm, bike, twisty, hours, own, to }: {
  legId: number; base: string; routeKm: number; dayKm: number; stops: FuelStop[]; canAccept: boolean;
  leisurely: boolean; longKm: number | null; bike: string | null; // longKm: on a leisurely trip, the normal limit for this day, when the day fits it
  own?: boolean; to: string; // own: the limit is the rider's own maximum
  hours?: { total: number; max: number; binds: boolean };
  twisty: { share: number; beforeKm: number } | null; // the limit is lower because of twisty road
}) {
  const u = useUnits();
  const [towns, setTowns] = useState<Town[] | null>(null);
  const [failed, setFailed] = useState(false); // the towns could not be looked up
  const [pending, start] = useWork();
  const [error, setError] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const accept = () => start(async () => {
    setError(null); setUndoing(false);
    try { const r = await acceptOverLimit(legId, true); if (r.error) setError(r.error); } catch { setError("That didn't go through. Reload the page and try again."); }
  });
  const undoTwisty = () => start(async () => {
    setError(null); setUndoing(true);
    try { await setTwisty(legId, "keep"); } catch { setError("That didn't go through. Reload the page and try again."); }
  });
  useEffect(() => {
    let live = true;
    const fallback = () => stops.filter((s) => s.km <= dayKm).flatMap((s) => { const p = stopTown(s); return p ? [{ ...p, km: s.km, fuel: true }] : []; });
    fetch(`/api/legs/${legId}/towns${own ? "?beds=1" : ""}`, { signal: AbortSignal.timeout(110000) })
      .then(async (r) => { const j = await r.json(); if (live) { setFailed(!r.ok); setTowns(r.ok && j.towns.length ? j.towns : fallback()); } })
      .catch(() => { if (live) { setFailed(true); setTowns(fallback()); } });
    return () => { live = false; };
  }, [legId, dayKm, stops, own]);

  const within = (towns ?? []).filter((t) => t.km > (own ? dayKm / 4 : 0) && t.km < routeKm);
  const both = within.filter((t) => routeKm - t.km <= dayKm);
  const best = both.length ? both.reduce((a, b) => (Math.abs(b.km - routeKm / 2) < Math.abs(a.km - routeKm / 2) ? b : a)) : within[within.length - 1];

  // Slow travel: nowhere to sleep within the rider's own maximum (Jesse, Dec 27). Riding on is then the way.
  const none = own && towns && !best && !failed;
  const rideOn = longKm || canAccept;
  const ride = (main: boolean) => <button type="button" className={main ? "btn w-full" : "btn-ghost w-full"} disabled={pending} onClick={accept}>{pending ? <Busy>Saving…</Busy> : `Ride to ${to} this day`}</button>;
  if (own) return (
    <section className="problem">
      <div>
        <h2 className="text-[21px] leading-tight font-bold">{none ? `The next town is ${u.d(routeKm)} away` : `${u.d(routeKm)} is ${u.gap(routeKm, dayKm)} over your own maximum`}</h2>
        {none && <p className="mt-1 leading-snug">That is {u.gap(routeKm, dayKm)} over your own maximum of {u.d(dayKm)}. The app found no town with a place to sleep before {to}.</p>}
        {best && <p className="mt-1 leading-snug">Sleep in {best.name} and it becomes two days of {u.d(best.km)} and {u.gap(routeKm, best.km)}.</p>}
        {towns && !best && failed && <p className="mt-1 leading-snug">The towns on the way could not be looked up just now. You can choose one yourself, or ride on to {to}.</p>}
      </div>
      {!towns && <p className="flex min-h-14 items-center"><Busy>Looking for a town to sleep in…</Busy></p>}
      {best && <Link href={sleepHref(base, best)} className="btn w-full">Add a night in {best.name}</Link>}
      {towns && !best && (failed || !rideOn) && <Link href={`${base}/sleep`} className="btn w-full">Add a night on the way</Link>}
      {towns && rideOn && ride(!!none)}
      {error && <p className="font-semibold text-alert">{error}</p>}
      <div className="flex flex-col items-center"><Link href={`${base}/change`} className="lnk">Other Options</Link></div>
    </section>
  );

  return (
    <section className="problem">
      <div>
        <h2 className="text-[21px] leading-tight font-bold">{hours?.binds ? `About ${hoursText(hours.total)} of riding is too long` : `${u.d(routeKm)} is ${u.gap(routeKm, dayKm)} ${leisurely ? "over your leisurely pace" : "too long"}`}</h2>
        {hours?.binds ? <p className="mt-1 leading-snug">The road is {u.d(routeKm)}. Your limit for this day is {hoursText(hours.max)} on the bike. Rests, fuel stops and borders come on top.</p>
          : hours && hours.total > hours.max + HOURS_SLACK && <p className="mt-1 leading-snug">It is also about {hoursText(hours.total)} of riding, and your limit for this day is {hoursText(hours.max)}.</p>}
        {twisty && <p className="mt-1 leading-snug">About {Math.round(twisty.share * 100)}% of this road is twisty, so the limit for this day is {u.d(dayKm)} instead of {u.d(twisty.beforeKm)}.</p>}
        {best && <p className="mt-1 leading-snug">Sleep in {best.name} and it becomes two days of {u.d(best.km)} and {u.gap(routeKm, best.km)}.</p>}
        {towns && !best && <p className="mt-1 leading-snug">Sleep over on the way to make it two days.</p>}
      </div>
      {!towns ? <p className="flex min-h-14 items-center"><Busy>Looking for a town to sleep in…</Busy></p>
        : best ? <Link href={sleepHref(base, best)} className="btn w-full">Add a night in {best.name}</Link>
        : <Link href={`${base}/sleep`} className="btn w-full">Add a night on the way</Link>}
      {longKm && (
        <div className="space-y-1.5">
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={accept}>{pending && !undoing ? <Busy>Saving…</Busy> : "Ride the longer distance this day"}</button>
          <p className="text-center text-[15px] leading-snug text-muted">Within the {u.d(longKm)} {bike ? `the ${bike} can do` : "you can ride"} that day. Your other days stay leisurely.</p>
        </div>
      )}
      {error && <p className="font-semibold text-alert">{error}</p>}
      <div className="flex flex-col items-center">
        {canAccept && !longKm && (
          <button type="button" className="lnk" disabled={pending} onClick={accept}>
            {pending && !undoing ? <Busy>Saving…</Busy> : "Keep this long day as it is"}
          </button>
        )}
        {twisty && <button type="button" className="lnk" disabled={pending} onClick={undoTwisty}>{pending && undoing ? <Busy>Saving…</Busy> : `Undo, keep the ${u.d(twisty.beforeKm)} limit`}</button>}
        <Link href={`${base}/change`} className="lnk">Other Options</Link>
      </div>
    </section>
  );
}
