"use client";

import { Busy } from "./Spinner";

import { useEffect, useState } from "react";
import { useWork } from "@/lib/useWork";
import PlacePicker from "./PlacePicker";
import { changeDayEnd } from "@/app/actions";
import type { Place } from "@/lib/types";

/** A place where a later day ends: picking it skips the days in between. */
export type LaterEnd = { place: Place; label: string; freed: number; hasStay: boolean };

export default function ChangeEnd({ legId, later, finalEnd, onDone }: { legId: number; later: LaterEnd[]; finalEnd?: string; onDone: () => void }) {
  const [place, setPlace] = useState<Place | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useWork();
  const short = (n: string) => n.split(",")[0];
  const hit = place ? later.find((l) => l.place.name === place.name) : undefined;
  const nights = (n: number) => `${n} night${n > 1 ? "s" : ""}`;
  const [towns, setTowns] = useState<{ name: string; lat: number; lon: number; km: number; fuel: boolean }[] | null>(null);
  const [limit, setLimit] = useState<number | null>(null);
  const [borderLimit, setBorderLimit] = useState<number | null>(null);
  const [townError, setTownError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/legs/${legId}/towns`, { signal: AbortSignal.timeout(110000) })
      .then(async (r) => { const j = await r.json(); if (!live) return; if (!r.ok) setTownError(j.error); else { setTowns(j.towns); setLimit(j.limit); setBorderLimit(j.borderLimit ?? null); } })
      .catch(() => live && setTownError("Towns along the route could not be looked up right now."));
    return () => { live = false; };
  }, [legId]);

  const save = (how: "extra" | "earlier" | null, last: "rideOn" | "endHere" = "endHere") =>
    start(async () => {
      setError(null);
      try {
        const r = await changeDayEnd(legId, place!, how, last);
        if (r.error) setError(r.error);
        else onDone();
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });

  return (
    <div className="space-y-3 rounded-xl bg-sand p-3">
      {later.length > 0 && !place && (
        <div className="space-y-1">
          <p className="label">Ride on to a later stop</p>
          <div className="flex flex-wrap gap-2">
            {later.map((l) => (
              <button key={l.place.name} type="button" className="chip" onClick={() => setPlace(l.place)}>{short(l.place.name)} · {l.label}</button>
            ))}
          </div>
        </div>
      )}
      {!place && (
        <div className="space-y-1">
          <p className="label">Towns on your route{limit ? ` within ${limit} km${borderLimit ? ` (${borderLimit} km once over the border)` : ""}` : ""}</p>
          {!towns && !townError && <p className="muted text-sm"><Busy>Finding towns along the route…</Busy></p>}
          {townError && <p className="muted text-sm">{townError} You can still search for a place below.</p>}
          {towns && towns.length === 0 && <p className="muted text-sm">No towns found within reach. Search for a place below.</p>}
          {towns && towns.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {towns.map((t) => (
                <button key={t.name} type="button" className="chip" onClick={() => setPlace({ name: t.name, lat: t.lat, lon: t.lon } as Place)}>
                  {t.name} · {t.km} km{t.fuel ? " ⛽" : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <PlacePicker label="End this day at" value={place} onChange={setPlace} />
      {place && !hit && (
        <div className="space-y-1">
          {finalEnd ? (
            <>
              <p className="text-sm font-medium">This is the last ride. What then?</p>
              <button type="button" className="btn w-full" disabled={pending} onClick={() => save(null, "rideOn")}>
                {pending ? <Busy>Saving…</Busy> : `Sleep in ${short(place.name)}, ride on to ${finalEnd} the next day`}
              </button>
              <p className="muted text-xs">Adds a travel day; the trip ends a day later.</p>
              <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save(null, "endHere")}>End the trip in {short(place.name)}</button>
            </>
          ) : (
            <>
              <p className="muted text-xs">You&apos;ll sleep in {short(place.name)} instead, and the next day starts from there.</p>
              <button type="button" className="btn w-full" disabled={pending} onClick={() => save(null)}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
            </>
          )}
        </div>
      )}
      {place && hit && hit.freed === 0 && (
        <button type="button" className="btn w-full" disabled={pending} onClick={() => save(null)}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
      )}
      {place && hit && hit.freed > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">You&apos;ll reach {short(place.name)} {nights(hit.freed)} early. What should happen?</p>
          {hit.hasStay ? (
            <button type="button" className="btn w-full" disabled={pending} onClick={() => save("extra")}>
              {pending ? <Busy>Saving…</Busy> : `Stay ${nights(hit.freed)} longer in ${short(place.name)}`}
            </button>
          ) : (
            <p className="muted text-xs">There&apos;s no stay booked in {short(place.name)}, so the extra nights can&apos;t go there.</p>
          )}
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("earlier")}>
            Move later days {hit.freed > 1 ? `${hit.freed} days` : "a day"} earlier
          </button>
          <p className="muted text-xs">The stops in between are dropped. Tap Plan this day again afterwards.</p>
        </div>
      )}
      {error && <p className="text-sm text-alert">{error}</p>}
    </div>
  );
}
