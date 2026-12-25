"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { dayPoints, googleParts } from "@/lib/nav";
import { short, stopName } from "@/lib/tripSteps";
import type { Leg, Stay } from "@/lib/types";
import { viaKm, VISIT_TEXT } from "@/lib/visits";
import { StopRow } from "./DayStops";
import HeadWind from "./HeadWind";
import { NavigateBig, NavigateDay } from "./Navigate";

/** Today's ride: the next fuel stop big, with Navigate. "I have filled up" moves on to the next one (kept on this phone). */
export default function TodayRide({ leg, stay, trip }: { leg: Leg; stay?: Stay; trip: string }) {
  const f = leg.fuel!;
  const key = `filled:${leg.id}:${leg.day}:${f.stops.map((s) => s.km).join("-")}`;
  const [done, setDone] = useState(0);
  useEffect(() => { try { setDone(Math.min(f.stops.length, Number(localStorage.getItem(key)) || 0)); } catch { /* private mode */ } }, [key, f.stops.length]);
  const move = (n: number) => { setDone(n); try { localStorage.setItem(key, String(n)); } catch { /* not kept */ } };

  const next = f.stops[done];
  const to = short(leg.to_place.name);
  const town = next ? stopName(next.name) : to;
  const points = dayPoints(leg);
  const arrive = f.dest_fuel === false ? `No fuel found in ${to}.` : f.dest_fuel === null ? "" : "Fill up when you arrive.";
  return (
    <>
      <section className="space-y-4 rounded-[20px] bg-ink p-5 text-white">
        <div>
          <p className="font-semibold text-[#facc15]">{next ? "Refuel next" : stay ? "Tonight" : "Where you end today"}</p>
          <h2 className="my-0.5 text-[34px] leading-[1.1] font-bold tracking-tight break-words">{town}</h2>
          <p className="text-lg leading-snug">
            {next ? `${next.gap_km} km ${done ? "from your last stop" : "from the start"}${!done && f.start_used ? `, counting ${f.start_used} km from yesterday` : ""}. Never ride more than ${f.max_km} km on a tank.${next.for_next_day ? ` Fill up: there is no fuel in ${to}.` : ""}`
              : `${f.stops.length ? `${f.route_km - f.stops[f.stops.length - 1].km} km to go` : `${f.route_km} km, no fuel stop needed`}. ${arrive}`}
          </p>
        </div>
        <NavigateBig place={next ?? leg.to_place} label={next ? `Fuel: ${town}` : to} className="flex min-h-[68px] w-full items-center justify-center gap-3 rounded-2xl bg-[#facc15] text-[21px] font-bold text-ink" />
        {next ? <button type="button" className="min-h-11 w-full text-[17px] font-semibold" onClick={() => move(done + 1)}>I have filled up</button>
          : done > 0 && <button type="button" className="min-h-11 w-full text-[17px] font-semibold" onClick={() => move(done - 1)}>Back to the last fuel stop</button>}
        {next && done > 0 && <button type="button" className="min-h-11 w-full text-base text-white/80" onClick={() => move(done - 1)}>Not yet, go back one stop</button>}
      </section>
      <HeadWind legId={leg.id} sig={`${leg.day}:${f.route_km}`} />
      <ol>
        {leg.from_place.visit && <StopRow icon="map" title={`Visiting: ${short(leg.from_place.name)}`}>Before you leave, {VISIT_TEXT[leg.from_place.visit]}</StopRow>}
        {[
          ...f.stops.map((s, i) => ({ km: s.km, row: <StopRow key={i} icon={i < done ? "check" : "fuel"} title={<span className={i < done ? "text-muted" : ""}>Refuel: {stopName(s.name)}</span>}>{s.km} km from the start</StopRow> })),
          ...viaKm(leg).filter((v) => v.place.visit).map((v) => ({ km: v.km, row: <StopRow key={`v${v.km}`} icon="map" title={`Visiting: ${short(v.place.name)}`}>{v.km} km from the start, {VISIT_TEXT[v.place.visit!]}</StopRow> })),
        ].sort((a, b) => a.km - b.km).map((x) => x.row)}
        <StopRow last icon={stay ? "bed" : "flag"} title={to}>{f.route_km} km from the start{stay?.accommodation ? `, ${stay.accommodation}` : ""}</StopRow>
      </ol>
      <div className={googleParts(points).length === 1 ? "flex flex-wrap justify-between gap-x-6" : ""}>
        {next && <Link href={`${trip}/day/${leg.id}/stop/${done}?from=today`} className="lnk">Skip or swap this stop</Link>}
        <NavigateDay points={points} />
      </div>
    </>
  );
}
