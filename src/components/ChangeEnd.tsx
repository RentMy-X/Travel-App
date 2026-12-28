"use client";

import { Busy } from "./Spinner";

import { useEffect, useState } from "react";
import type { Fixed } from "@/lib/fixedDays";
import { useChange } from "./Refused";
import PlacePicker from "./PlacePicker";
import { acceptOverLimit, changeDayEnd, townFit, type TownFit } from "@/app/actions";
import type { Place } from "@/lib/types";
import { samePlace, sameTown } from "@/lib/visits";
import { useUnits } from "./UnitsProvider";

/** A place where a later day ends: picking it skips the days in between. */
export type LaterEnd = { place: Place; label: string; freed: number; hasStay: boolean; km: number;
  /** The trip's last ride ends there, back where it started. */
  home: boolean;
  /** The first place on fixed days there or after it, and (when it is this one) where the free days can go before the ride. */
  fixed?: Fixed; wait?: "leaveLater" | "rest" };
/** Where the day ends now. `keep`: it is too long, but the rider may ride it anyway. */
export type NowEnd = { place: Place; day: string; km: number | null; keep: boolean; leisurely: boolean };

export default function ChangeEnd({ legId, later, reach, homeOver, now, finalEnd, pick, onDone }: { /** Chosen already when the screen opens. */ pick?: Place; legId: number; later: LaterEnd[]; reach: number; /** Home is a little further than the limit: by how much. */ homeOver?: string; now: NowEnd; finalEnd?: string; onDone: () => void }) {
  const u = useUnits();
  const [place, setPlace] = useState<Place | null>(pick ?? null);
  const { pending, run, note } = useChange(onDone);
  const short = (n: string) => n.split(",")[0];
  const hit = place ? later.find((l) => sameTown(l.place, place)) : undefined;
  // The town the day ends in now, picked again.
  const same = !!place && samePlace(place, now.place);
  const near = later.filter((l) => l.km <= reach || (l.home && homeOver));
  const nights = (n: number) => `${n} night${n > 1 ? "s" : ""}`;
  const [towns, setTowns] = useState<{ name: string; lat: number; lon: number; km: number; fuel: boolean }[] | null>(null);
  const [limit, setLimit] = useState<number | null>(null);
  const [borderLimit, setBorderLimit] = useState<number | null>(null);
  const [townError, setTownError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/legs/${legId}/towns`, { signal: AbortSignal.timeout(110000) })
      .then(async (r) => { const j = await r.json(); if (!live) return; if (!r.ok) setTownError(j.error); else { setTowns(j.towns.filter((t: Place) => !samePlace(t, now.place))); setLimit(j.limit); setBorderLimit(j.borderLimit ?? null); } })
      .catch(() => live && setTownError("Towns along the route could not be looked up right now."));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legId]);

  // A town past a later stop: the next day would turn back to that stop (Jesse, Dec 26).
  const [past, setPast] = useState<{ place: Place; fit: TownFit | null } | null>(null);
  useEffect(() => {
    if (!place) return;
    let live = true;
    townFit(legId, place).catch(() => null).then((fit) => { if (live) setPast({ place, fit }); });
    return () => { live = false; };
  }, [legId, place]);
  const later1 = place && past?.place === place ? past.fit?.later : undefined, back = later1 && !later1.next ? later1.from : null;
  // `sure`: the button itself says that fixed days move.
  const save = (how: "extra" | "earlier" | "leaveLater" | "rest" | null, last: "rideOn" | "endHere" = "endHere", sure = false) =>
    run((anyway) => changeDayEnd(legId, place!, how, last, anyway), sure);
  const keep = () => run(() => acceptOverLimit(legId, true));

  return (
    <div className="space-y-5">
      {now.keep && (!place || same) && (
        <div className="space-y-1.5">
          <button type="button" className="btn w-full" disabled={pending} onClick={keep}>{pending ? <Busy>Saving…</Busy> : `Keep ${short(now.place.name)}, ${u.d(now.km!)}`}</button>
          <p className="muted">{now.leisurely ? "You ride the longer distance this day. Your other days stay leisurely." : "You ride this long day as it is."}</p>
        </div>
      )}
      {near.length > 0 && !place && (
        <div className="space-y-1">
          <p className="label">Ride on to a later stop</p>
          <div className="flex flex-wrap gap-2">
            {near.map((l) => (
              <button key={l.place.name} type="button" className="chip" onClick={() => setPlace(l.place)}>{short(l.place.name)}, {u.d(l.km)}, currently {l.label.toLowerCase()}</button>
            ))}
          </div>
        </div>
      )}
      {!place && (
        <div className="space-y-1">
          <p className="label">Towns on your route{limit ? ` within ${u.d(limit)}${borderLimit ? ` (${u.d(borderLimit)} once over the border)` : ""}` : ""}</p>
          {!towns && !townError && <p className="muted text-sm"><Busy>Finding towns along the route…</Busy></p>}
          {townError && <p className="muted text-sm">{townError} You can still search for a place below.</p>}
          {towns && towns.length === 0 && <p className="muted text-sm">No towns found within reach. Search for a place below.</p>}
          {towns && towns.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {towns.map((t) => (
                <button key={t.name} type="button" className="chip" onClick={() => setPlace({ name: t.name, lat: t.lat, lon: t.lon } as Place)}>
                  {t.name}, {u.d(t.km)}{t.fuel ? ", fuel" : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <PlacePicker label="End this day at" value={place} onChange={setPlace} />
      {same && !now.keep && <p>{now.day} already ends in {short(now.place.name)}.</p>}
      {place && !same && !hit && (
        <div className="space-y-1">
          {finalEnd ? (
            <>
              <p className="text-sm font-medium">This is the last ride. What then?</p>
              <button type="button" className="btn w-full" disabled={pending} onClick={() => save(null, "rideOn")}>
                {pending ? <Busy>Saving…</Busy> : `Sleep in ${short(place.name)}, ride on to ${finalEnd} the next day`}
              </button>
              <p className="muted">Adds a travel day; the trip ends a day later.</p>
              <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save(null, "endHere")}>End the trip in {short(place.name)}</button>
            </>
          ) : (
            <>
              {back ? <p className="font-semibold text-alert">{short(place.name)} is past {back}, so the next day would turn back. To skip the stops in between, first let this day end in {back}, then change the end to {short(place.name)}.</p>
                : <p className="muted">You&apos;ll sleep in {short(place.name)} instead, and the next day starts from there.</p>}
              <button type="button" className={back ? "btn-ghost w-full" : "btn w-full"} disabled={pending} onClick={() => save(null)}>{pending ? <Busy>Saving…</Busy> : back ? "Save it anyway" : "Save"}</button>
            </>
          )}
        </div>
      )}
      {place && hit && hit.freed === 0 && (
        <button type="button" className="btn w-full" disabled={pending} onClick={() => save(null)}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
      )}
      {place && hit?.home && hit.freed > 0 && !hit.wait && (
        <div className="space-y-2">
          <p>{u.d(hit.km)}, straight home{homeOver ? `, ${homeOver}` : ""}. The trip ends {hit.freed > 1 ? `${hit.freed} days` : "a day"} earlier, and the {hit.freed > 1 ? "nights" : "night"} in between {hit.freed > 1 ? "are" : "is"} dropped.</p>
          <button type="button" className="btn w-full" disabled={pending} onClick={() => save("earlier", "endHere", !!hit.fixed)}>{pending ? <Busy>Saving…</Busy> : `Ride home to ${short(place.name)}`}</button>
        </div>
      )}
      {place && hit && hit.freed > 0 && !(hit.home && !hit.wait) && (
        <div className="space-y-2">
          <p className="text-sm font-medium">You&apos;ll reach {short(place.name)} {nights(hit.freed)} early. What should happen?</p>
          {hit.wait && (
            <button type="button" className="btn w-full" disabled={pending} onClick={() => save(hit.wait!)}>
              {pending ? <Busy>Saving…</Busy> : hit.wait === "leaveLater" ? `Leave ${hit.freed > 1 ? `${hit.freed} days` : "a day"} later` : "Rest before this ride"}
            </button>
          )}
          {hit.hasStay ? (
            <button type="button" className={hit.wait ? "btn-ghost w-full" : "btn w-full"} disabled={pending} onClick={() => save("extra")}>
              {pending && !hit.wait ? <Busy>Saving…</Busy> : `Stay ${nights(hit.freed)} longer in ${short(place.name)}`}
            </button>
          ) : (
            <p className="muted">There&apos;s no stay booked in {short(place.name)}, so the extra nights can&apos;t go there.</p>
          )}
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("earlier", "endHere", true)}>
            {hit.fixed ? `Move ${hit.fixed.place} to ${hit.fixed.earlier}` : `Move later days ${hit.freed > 1 ? `${hit.freed} days` : "a day"} earlier`}
          </button>
          {hit.fixed && <p className="muted">{hit.fixed.place} is fixed on {hit.fixed.days}.</p>}
          <p className="muted">The stops in between are dropped, and the day is planned again by itself.</p>
        </div>
      )}
      {note}
    </div>
  );
}
