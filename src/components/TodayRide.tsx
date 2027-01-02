"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { dayPoints, googleParts, onOwnRoad, OTHER_APPS } from "@/lib/nav";
import { fuelPlace, noFuelText } from "@/lib/nearFuel";
import { hasRouteFile, short, stopName } from "@/lib/tripSteps";
import type { Leg, Stay } from "@/lib/types";
import { inSpot, type Spot } from "@/lib/tips";
import { viaKm, VISIT_TEXT } from "@/lib/visits";
import { sleepWord } from "@/lib/sleeping";
import type { Crossing } from "@/lib/borders";
import { BendList } from "./BendList";
import { bendRows, BendSummary, BorderRow, gravelRows, GravelSummary, PastRow, StopRow, SurfaceNote } from "./DayStops";
import HeadWind from "./HeadWind";
import { NavigateBig, NavigateDay } from "./Navigate";
import { RouteFileButton } from "./SaveRoute";
import { useUnits } from "./UnitsProvider";

const BIG = "flex min-h-[68px] w-full items-center justify-center gap-3 rounded-2xl bg-[#facc15] text-[21px] font-bold text-ink";

/** Today's ride: the next fuel stop big, and the day's GPX file (Jesse, Dec 28). "I have filled up" moves on to the next one (kept on this phone). */
export default function TodayRide({ leg, stay, trip, blocked = [], borders = [], show }: { show: { bends: boolean; gravel: boolean }; borders?: Crossing[]; leg: Leg; stay?: Stay; trip: string; blocked?: Spot[] }) {
  const u = useUnits();
  const f = leg.fuel!;
  // How far the rider got with fuel, in km: it still fits when the stops further on change (a tip about a closed one).
  const key = `filledkm:${leg.id}:${leg.day}`;
  const [doneKm, setDoneKm] = useState(0);
  const done = f.stops.filter((s) => s.km <= doneKm).length;
  useEffect(() => { try { setDoneKm(Number(localStorage.getItem(key)) || 0); } catch { /* private mode */ } }, [key]);
  const move = (n: number) => { const km = n ? f.stops[n - 1].km : 0; setDoneKm(km); try { localStorage.setItem(key, String(km)); } catch { /* not kept */ } };

  const next = f.stops[done];
  const to = short(leg.to_place.name);
  const town = next ? stopName(next.name, u) : to;
  const points = dayPoints(leg);
  const arrive = f.dest_fuel === false ? noFuelText(f, `in ${to}`, u) : f.dest_fuel === null ? "" : "Fill up when you arrive.";
  return (
    <>
      <section className="space-y-4 rounded-[20px] bg-ink p-5 text-white">
        <div>
          <p className="font-semibold text-[#facc15]">{next ? "Refuel next" : stay ? "Tonight" : "Where you end today"}</p>
          <h2 className="my-0.5 text-[34px] leading-[1.1] font-bold tracking-tight break-words">{town}</h2>
          {next && inSpot(next, blocked) && <p className="text-lg font-bold text-[#facc15]">Reported closed or without fuel</p>}
          <p className="text-lg leading-snug">
            {next ? `${u.d(next.gap_km)} ${done ? "from your last stop" : "from the start"}${!done && f.start_used ? `, counting ${u.d(f.start_used)} ${f.start_near ? `since you filled up ${u.say(fuelPlace(f.start_near))}` : "from yesterday"}` : ""}. Never ride more than ${u.d(f.max_km)} on a tank.${next.for_next_day ? ` Fill up: there is no fuel in ${to}.` : next.long_km ? ` Fill up: your next fuel is ${u.d(next.long_km)} further.` : ""}`
              : `${f.stops.length ? `${u.d(f.route_km - f.stops[f.stops.length - 1].km)} to go` : `${u.d(f.route_km)}, no fuel stop needed`}. ${arrive}`}
          </p>
        </div>
        {OTHER_APPS ? <NavigateBig url={onOwnRoad(f, done ? f.stops[done - 1].km : 0, next ?? leg.to_place, next?.km ?? f.route_km)} place={next ?? leg.to_place} label={next ? `Fuel: ${town}` : to} className={BIG} />
          : hasRouteFile(leg) && <RouteFileButton main href={`${trip}/day/${leg.id}/beeline?save=1&back=today`} className={`${BIG} px-3 py-2 !text-[19px] leading-tight`} />}
        {next ? <button type="button" className="min-h-11 w-full text-[17px] font-semibold" onClick={() => move(done + 1)}>I have filled up</button>
          : done > 0 && <button type="button" className="min-h-11 w-full text-[17px] font-semibold" onClick={() => move(done - 1)}>Back to the last fuel stop</button>}
        {next && done > 0 && <button type="button" className="min-h-11 w-full text-base text-white/80" onClick={() => move(done - 1)}>Not yet, go back one stop</button>}
      </section>
      <HeadWind legId={leg.id} sig={`${leg.day}:${f.route_km}`} />
      <BendList show={show}>
        {leg.from_place.visit && <StopRow icon="map" title={`Visiting: ${short(leg.from_place.name)}`}>Before you leave, {VISIT_TEXT[leg.from_place.visit]}</StopRow>}
        <BendSummary f={f} u={u} />
        <GravelSummary f={f} u={u} />
        {[
          ...f.stops.map((s, i) => ({ km: s.km, row: <StopRow key={i} icon={i < done ? "check" : "fuel"} title={<span className={i < done ? "text-muted" : ""}>Refuel: {stopName(s.name, u)}</span>}>{u.d(s.km)} from the start</StopRow> })),
          ...viaKm(leg).filter((v) => v.place.visit).map((v) => ({ km: v.km, row: <StopRow key={`v${v.km}`} icon="map" title={`Visiting: ${short(v.place.name)}`}>{u.d(v.km)} from the start, {VISIT_TEXT[v.place.visit!]}</StopRow> })),
          ...viaKm(leg).filter((v) => v.place.side === "past").map((v) => ({ km: v.km, row: <PastRow key={`p${v.km}`} place={v.place} /> })),
          ...borders.map((x) => ({ km: x.km, row: <BorderRow key={`b${x.km}`} x={x} u={u} /> })),
          ...bendRows(f, u, `${trip}/day/${leg.id}`, true),
          ...gravelRows(f, u, `${trip}/day/${leg.id}`, true),
        ].sort((a, b) => a.km - b.km).map((x) => x.row)}
        <StopRow last icon={stay ? "bed" : "flag"} title={to}>{u.d(f.route_km)} from the start{sleepWord(stay) ? `, ${sleepWord(stay)}` : ""}</StopRow>
      </BendList>
      <SurfaceNote f={f} />
      <div className={googleParts(points).length === 1 ? "flex flex-wrap justify-between gap-x-6" : ""}>
        {next && <Link href={`${trip}/day/${leg.id}/stop/${done}?from=today`} className="lnk">Skip or swap this stop</Link>}
        <NavigateDay points={points} />
      </div>
    </>
  );
}
