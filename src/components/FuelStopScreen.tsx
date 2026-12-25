"use client";

import { nudge } from "./Nudge";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { StationChoice } from "@/lib/fuel";
import { ON_ROUTE_M } from "@/lib/limits";
import { googleCheck } from "@/lib/nav";
import { stopName } from "@/lib/tripSteps";
import type { FuelStop } from "@/lib/types";
import { NavigateBig } from "./Navigate";
import { RowBody, RowLink } from "./Screen";
import { Busy } from "./Spinner";

/** One fuel stop: navigate, check if it's open, never use it again, or use another within reach. The rest of the day follows. */
export default function FuelStopScreen({ legId, index, stop, fromKm, back }: { legId: number; index: number; stop: FuelStop; fromKm: number; back: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [list, setList] = useState<StationChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const town = stopName(stop.name);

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
        <RowLink external href={googleCheck(stop)} icon="map" title="Check if it is open" sub="Opens the Refueling Point in Google Maps" />
        <button type="button" className="row" onClick={() => send("skip", { lat: stop.lat, lon: stop.lon, label: stop.name }, "Skipping it and planning the day again…")}>
          <RowBody icon="skip" title="Don't use this one" sub="It is skipped on every trip. Undo it under Settings" />
        </button>
      </section>
      <section>
        <h2 className="h2 mb-2">Use another one instead</h2>
        {!list && !listError && <p className="py-3"><Busy>Looking for others within reach…</Busy></p>}
        {listError && <p>{listError} <button type="button" className="lnk" onClick={() => { setListError(null); setRound(round + 1); }}>Try again</button></p>}
        {list?.length === 0 && <p className="muted">No other Refueling Points within reach of your last fill-up.</p>}
        {list?.map((s) => (
          <button key={`${s.lat},${s.lon}`} type="button" className="row" onClick={() => send("choose", { lat: s.lat, lon: s.lon }, "Using this one and planning the rest of the day…")}>
            <RowBody title={`${s.brand || "Refueling Point"}, ${s.town}`}
              sub={`${s.gap_km} km from the last fill-up, ${s.offset_m <= ON_ROUTE_M ? "on your route" : `about ${Math.max(1, Math.round((s.offset_m * 2) / 1000))} km detour`}${s.cluster > 1 ? `, ${s.cluster} Refueling Points here` : ""}`} />
          </button>
        ))}
      </section>
      <p className="muted">The rest of the day is worked out again by itself.</p>
    </>
  );
}
