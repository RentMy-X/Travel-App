"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/lib/useGo";
import type { Fixed } from "@/lib/fixedDays";
import { useChange } from "./Refused";
import { addOvernightStop, changeDayEnd, townFit, type TownFit } from "@/app/actions";
import Link from "next/link";
import { addDays, fmtDay, isUndated } from "@/lib/dates";
import { stopTown } from "@/lib/stopTown";
import { ASK_SLEEPING } from "@/lib/sleeping";
import type { FuelStop, Place } from "@/lib/types";
import { days, type LaterStay } from "@/lib/tripSteps";
import Icon from "./Icon";
import PlacePicker from "./PlacePicker";
import { Busy } from "./Spinner";
import { StepButtons, useStepHead } from "./Steps";
import { useUnits } from "./UnitsProvider";

type Town = { name: string; lat: number; lon: number; km?: number; fuel?: boolean };
type How = "push" | "start" | `take-${number}` | `later-${number}`;

/** Split a day in two with a night on the way: the town, what the two days become, and where the extra day comes from. */
export default function SleepOver({ legId, trip, from, to, dayNumber, routeKm, dayKm, stops, first, laterStays, earlierStays, accommodations, tripStart, tripEnd, today, fixed, canStart: free }: {
  legId: number; trip: string; from: string; to: string; dayNumber: number; routeKm: number | null; dayKm: number; stops: FuelStop[]; first: Town | null;
  laterStays: LaterStay[]; earlierStays: { id: number; name: string; nights: number }[]; accommodations: string[]; tripStart: string; tripEnd: string; today: string;
  fixed: Fixed | null; canStart: boolean; // a place on fixed days that comes after, and whether leaving earlier moves nothing that is fixed
}) {
  const u = useUnits();
  const router = useRouter();
  const [town, setTown] = useState<Town | null>(first);
  const [acc, setAcc] = useState<string | null>(null);
  const [how, setHow] = useState<How>(!fixed ? "push" : earlierStays.length ? `take-${earlierStays[0].id}` : free && addDays(tripStart, -1) >= today ? "start" : laterStays.length ? `later-${laterStays[0].id}` : "push");
  const { pending, run, note } = useChange(() => router.push(trip));
  // With the town chosen: what the days become and where the rider sleeps, and then where the extra day comes from (Jesse, Dec 29: nothing below the edge).
  const [step, setStep] = useState(0);
  const go = (n: number) => { setStep(n); window.scrollTo(0, 0); };
  // A town the rider searched for can lie past this day's end: a night there would make the road turn back (Jesse, Dec 26).
  const [fit, setFit] = useState<{ town: Town; fit: TownFit | null } | null>(null);
  useEffect(() => {
    if (!town || town.km) return;
    let live = true;
    townFit(legId, { name: town.name, lat: town.lat, lon: town.lon }).catch(() => null).then((f) => { if (live) setFit({ town, fit: f }); });
    return () => { live = false; };
  }, [legId, town]);
  const checking = !!town && !town.km && fit?.town !== town;
  const off = town && fit?.town === town ? fit.fit : null;
  useStepHead(town && !off ? { sub: `Step ${step + 1} of 2`, onBack: step ? () => { if (!pending) go(0); } : first ? undefined : () => setTown(null) } : {});

  // Every town on the route within the limit, furthest first (Jesse, Dec 23); fuel stop towns if they can't be looked up.
  const [towns, setTowns] = useState<Town[] | null>(null);
  const [lim, setLim] = useState<{ limit: number; borderLimit?: number; visits?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    const fallback = () => stops.filter((s) => s.km <= dayKm).flatMap((s) => { const p = stopTown(s); return p ? [{ ...p, km: s.km, fuel: true }] : []; });
    fetch(`/api/legs/${legId}/towns`, { signal: AbortSignal.timeout(110000) })
      .then(async (r) => { const j = await r.json(); if (!live) return; if (r.ok) { setTowns(j.towns.length ? j.towns : fallback()); setLim({ limit: j.limit, borderLimit: j.borderLimit, visits: j.visits }); } else setTowns(fallback()); })
      .catch(() => live && setTowns(fallback()));
    return () => { live = false; };
  }, [legId, dayKm, stops]);

  if (!town) {
    const seen = new Set<string>();
    // Towns past this day's end belong to the next ride, so they can't split this one.
    const offer = [...(towns ?? [])].filter((t) => !routeKm || (t.km ?? 0) < routeKm).reverse().filter((t) => !seen.has(t.name) && !!seen.add(t.name)).slice(0, 8);
    return (
      <div className="space-y-5">
        <section>
          <h2 className="h2 mb-2">Towns on your route</h2>
          <p className="mb-2 text-[15px] leading-snug text-muted">Within {lim ? `${u.d(lim.limit)}${lim.borderLimit ? ` (${u.d(lim.borderLimit)} once over the border)` : ""}${lim.visits ? " (less after a visit)" : ""}` : `${u.d(dayKm)}`} of {from}, furthest first.</p>
          {!towns && <p className="py-3"><Busy>Finding towns along the route…</Busy></p>}
          {towns && !offer.length && <p className="muted">No towns found. Search for a place below.</p>}
          {offer.map((t) => (
            <button key={t.name} type="button" className="row" onClick={() => setTown(t)}>
              <span className="min-w-0 flex-1"><span className="block text-[17px] font-semibold">{t.name}</span><span className="block text-[15px] text-muted">{u.d(t.km!)} from {from}{routeKm && t.km ? `, then ${u.gap(routeKm, t.km)}` : ""}{t.fuel ? ", fuel" : ""}</span></span>
              <Icon name="next" size={18} className="text-[#8a8d90]" />
            </button>
          ))}
        </section>
        <PlacePicker label="Or search for another place" value={null} onChange={(p) => p && setTown(p)} />
      </div>
    );
  }

  const undated = isUndated(tripStart);
  const canStart = free && addDays(tripStart, -1) >= today;
  const end = (d: string) => fmtDay(d, { weekday: "short", day: "numeric", month: "long" }).replace(",", "");
  const same = undated ? "the trip stays as long" : `done on ${end(tripEnd)}`;
  const later = { k: "push" as How, t: "The trip ends a day later", s: undated ? "One day longer in all" : `On ${end(addDays(tripEnd, 1))}` };
  const opts: { k: How; t: string; s: string }[] = [
    ...(fixed ? [] : [later]),
    ...laterStays.map((s) => ({ k: `later-${s.id}` as How, t: `One night less in ${s.name}`, s: `${days(s.nights - 1, "night")} there, ${same}` })),
    ...earlierStays.map((s) => ({ k: `take-${s.id}` as How, t: `One night less in ${s.name}`, s: `${days(s.nights - 1, "night")} there, ${same}` })),
    ...(canStart && (fixed || how === "start") ? [{ k: "start" as How, t: "Leave a day earlier", s: `On ${end(addDays(tripStart, -1))}` }] : []),
    // The last choice: it moves the fixed days.
    ...(fixed ? [{ ...later, t: `Move ${fixed.place} to ${fixed.later}`, s: `Currently fixed on ${fixed.days}. The trip ends a day later` }] : []),
  ];
  const place: Place = { name: town.name, lat: town.lat, lon: town.lon };
  const [kind, stop] = how.split("-") as ["push" | "start" | "take" | "later", string?];
  const save = () => run((anyway) => addOvernightStop(legId, place, kind, acc, 1, true, stop ? +stop : null, anyway), how === "push");
  const name = town.name.split(",")[0];
  if (off) return (
    <div className="space-y-4">
      <div>
        <h2 className="h2">{off.at === "past" ? `${name} is past ${to}` : `${name} is where this day ${off.at === "start" ? "starts" : "ends"}`}</h2>
        <p className="mt-1 leading-snug">{off.at === "past" ? `This day ends in ${to}. A night in ${name} first would make the road turn back.` : "A night there would leave a ride of only a few {u.unit}."}</p>
      </div>
      {off.canEnd && (
        <div className="space-y-1.5">
          <button type="button" className="btn w-full" disabled={pending} onClick={() => run((anyway) => changeDayEnd(legId, place, null, "endHere", anyway))}>{pending ? <Busy>Saving…</Busy> : `End day ${dayNumber} in ${name}`}</button>
          <p className="muted">Instead of {to}. The trip stays as long as it is.</p>
        </div>
      )}
      {off.later && <Link href={`${trip}/day/${off.later.legId}/sleep?${new URLSearchParams({ name: town.name, lat: String(town.lat), lon: String(town.lon) })}`} className="btn-ghost w-full">Add the night to {off.later.day.toLowerCase()}</Link>}
      <button type="button" className="lnk" onClick={() => setTown(null)}>Choose another town</button>
      {note}
    </div>
  );
  const line = "absolute top-10 bottom-0 left-[17px] w-0.5 bg-line";
  const dot = "flex size-9 shrink-0 items-center justify-center rounded-full bg-[#f4f4f3]";

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (step) save(); else go(1); }}>
      {step === 0 && <ol>
        <li className="relative flex min-h-[54px] gap-3.5"><span className={line} /><span className={dot}><Icon name="flag" size={20} /></span>
          <p className="text-[17px] leading-snug font-semibold">Day {dayNumber}: {from} to {name}{town.km ? <span className="block text-[15px] font-normal text-muted">{u.d(town.km)}</span> : null}</p></li>
        <li className="relative flex min-h-[54px] gap-3.5"><span className={line} /><span className={dot}><Icon name="bed" size={20} /></span>
          <p className="flex-1 text-[17px] leading-snug font-semibold">Sleep in {name}</p>
          <button type="button" className="lnk self-start" onClick={() => setTown(null)}>Change</button></li>
        <li className="flex gap-3.5"><span className={dot}><Icon name="flag" size={20} /></span>
          <p className="text-[17px] leading-snug font-semibold">Day {dayNumber + 1}: {name} to {to}{town.km && routeKm ? <span className="block text-[15px] font-normal text-muted">{u.gap(routeKm, town.km)}</span> : null}</p></li>
      </ol>}

      {ASK_SLEEPING && step === 0 && accommodations.length > 0 && (
        <section>
          <h2 className="h2 mb-2.5">Where will you sleep? <span className="text-base font-normal text-muted">Optional</span></h2>
          <div className="flex flex-wrap gap-2">
            {accommodations.map((a) => <button key={a} type="button" aria-pressed={acc === a} className={`chip ${acc === a ? "chip-on" : ""}`} onClick={() => setAcc(acc === a ? null : a)}>{a}</button>)}
          </div>
        </section>
      )}

      {step === 1 && <fieldset className="space-y-2.5">
        <legend className="h2 pb-2 !text-[17px]">Where does the extra day come from?</legend>
        {opts.map((o) => (
          <label key={o.k} className={`flex min-h-[68px] cursor-pointer items-center gap-3.5 rounded-[14px] border-2 px-3.5 py-2.5 ${how === o.k ? "border-sea" : "border-line"}`}>
            <input type="radio" name="how" className="size-[22px] shrink-0 accent-sea" checked={how === o.k} onChange={() => setHow(o.k)} />
            <span><span className="block text-[17px] leading-snug font-semibold">{o.t}</span><span className="block text-[15px] leading-snug text-muted">{o.s}</span></span>
          </label>
        ))}
        {canStart && !fixed && how !== "start" && <button type="button" className="lnk" onClick={() => setHow("start")}>Leave a day earlier instead</button>}
      </fieldset>}

      {checking ? <p className="flex min-h-14 items-center justify-center"><Busy>Checking the town…</Busy></p> : <StepButtons last={!!step} label="Add this night" pending={pending} />}
      {note}
    </form>
  );
}
