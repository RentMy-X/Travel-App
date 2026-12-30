"use client";

import { nudge } from "./Nudge";
import { useEffect, useState } from "react";
import { useRouter } from "@/lib/useGo";
import type { StationChoice } from "@/lib/fuel";
import { googleCheck, OTHER_APPS } from "@/lib/nav";
import { stopName } from "@/lib/tripSteps";
import type { FuelStop } from "@/lib/types";
import { NavigateBig } from "./Navigate";
import { RowBody, RowLink } from "./Screen";
import { emptyTip, openTip } from "./TipHost";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";

/** One fuel stop: navigate, check if it's open, never use it again, or use another within reach. The rest of the day follows. */
export default function FuelStopScreen({ legId, index, stop, fromKm, back }: { legId: number; index: number; stop: FuelStop; fromKm: number; back: string }) {
  const u = useUnits();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [list, setList] = useState<StationChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const town = stopName(stop.name);
  // Only towns are named, never brands (Jesse, Dec 25): the rider picks the station there. So one row per town
  // (with the station closest to the road), and not the town this stop is already in.
  const towns = list && list.filter((s) => stopName(s.town) !== town && !list.some((o) => o !== s && o.town === s.town && (o.offset_m < s.offset_m || (o.offset_m === s.offset_m && o.km < s.km))));

  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(`/api/legs/${legId}/stations?from=${fromKm}`, { signal: AbortSignal.timeout(110000) })
      .then(async (r) => { const j = await r.json(); if (!live) return; if (r.ok) setList(j.stations); else setListError(j.error); })
      .catch(() => live && setListError("That took too long."));
    return () => { live = false; };
  }, [legId, fromKm, round]);

  const send = async (action: "skip" | "choose", station: { lat: number; lon: number; label?: string }, text: string) => {
    setBusy(text); setError(null);
    try {
      const r = await fetch(`/api/legs/${legId}/stations`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, stop: index, station }), signal: AbortSignal.timeout(110000) });
      const j = await r.json();
      if (!r.ok) setError(j.error ?? "That didn't work. Try again.");
      else { router.push(back); router.refresh(); nudge(); return; }
    } catch {
      setError("That took too long. Try again in a minute.");
    }
    setBusy(null);
  };

  if (busy) return <p className="py-10 text-center text-[17px]"><Busy>{busy}</Busy></p>;
  return (
    <>
      {error && <p className="font-semibold text-alert">{error}</p>}
      <NavigateBig place={stop} label={`Fuel: ${town}`} />
      <section>
        {OTHER_APPS && <RowLink external href={googleCheck(stop)} icon="map" title="See what is open there" sub="Opens the Refueling Points around it in Google Maps" />}
        <button type="button" className="row" onClick={() => openTip(emptyTip({ lat: stop.lat, lon: stop.lon, place: town, type: "fuel", station: true, radius_m: 150 }))}>
          <RowBody icon="tip" title="Add a tip about this stop" sub="Closed, no fuel, or a good stop" />
        </button>
        <button type="button" className="row" onClick={() => send("skip", { lat: stop.lat, lon: stop.lon, label: stop.name }, "Skipping it and planning the day again…")}>
          <RowBody icon="skip" title="Don't use this one" sub="It is skipped on every trip, and another one is used, maybe in the same town. Undo it under My Settings" />
        </button>
      </section>
      <section>
        <h2 className="h2 mb-2">Refuel in another town instead</h2>
        {!list && !listError && <p className="py-3"><Busy>Looking for others within reach…</Busy></p>}
        {listError && <p>{listError} <button type="button" className="lnk" onClick={() => { setListError(null); setRound(round + 1); }}>Try again</button></p>}
        {towns?.length === 0 && <p className="muted">No other towns with fuel within reach of your last fill-up.</p>}
        {towns?.map((s) => (
          <button key={`${s.lat},${s.lon}`} type="button" className="row" onClick={() => send("choose", { lat: s.lat, lon: s.lon }, "Using this one and planning the rest of the day…")}>
            <RowBody title={stopName(s.town, u)} sub={`${u.d(s.gap_km)} from the last fill-up`} />
          </button>
        ))}
      </section>
      <p className="muted">The rest of the day is worked out again by itself.</p>
    </>
  );
}
