import { Fragment } from "react";
import Link from "next/link";
import { mapsLink } from "@/lib/geo";
import type { Leg, Stay } from "@/lib/types";
import { viaKm, VISIT_TEXT } from "@/lib/visits";
import { days, short, stopName } from "@/lib/tripSteps";
import { daysBetween } from "@/lib/dates";
import { inSpot, type Spot } from "@/lib/tips";
import { stayDays } from "@/lib/fixedDays";
import FixedMark from "./FixedMark";
import Icon, { type IconName } from "./Icon";
import { NavigateIcon } from "./Navigate";

export function StopRow({ icon, title, children, right, last = false }: { icon: IconName; title: React.ReactNode; children?: React.ReactNode; right?: React.ReactNode; last?: boolean }) {
  return (
    <li className="relative flex min-h-[60px] gap-3.5 pb-3">
      {!last && <span aria-hidden className="absolute top-10 bottom-0 left-[17px] w-0.5 bg-line" />}
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#f4f4f3]"><Icon name={icon} size={20} /></span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-[17px] leading-snug font-semibold">{title}</p>
        <div className="text-[15px] leading-snug text-muted">{children}</div>
      </div>
      {right}
    </li>
  );
}

/** The day as a line of stops: start, fuel stops, and where you sleep. */
export default function DayStops({ leg, stay, base, start, blocked = [] }: { leg: Leg; stay?: Stay; base: string; start?: string; blocked?: Spot[] }) {
  const f = leg.fuel!;
  const from = short(leg.from_place.name), to = short(leg.to_place.name);
  const visits = viaKm(leg).filter((v) => v.place.visit);
  const visitRow = (v: (typeof visits)[number]) => (
    <StopRow key={`v${v.km}`} icon="map" title={`Visiting: ${short(v.place.name)}`} right={<NavigateIcon place={v.place} label={short(v.place.name)} />}>{v.km} km from the start, {VISIT_TEXT[v.place.visit!]}</StopRow>
  );
  return (
    <>
    <ol>
      {leg.from_place.visit && <StopRow icon="map" title={`Visiting: ${from}`}>Before you leave, {VISIT_TEXT[leg.from_place.visit]}</StopRow>}
      <StopRow icon="flag" title={<a href={mapsLink(leg.from_place)} target="_blank" rel="noreferrer">Start in {from}</a>}>
        {f.start_used ? `No fuel in ${from}: you leave with about ${f.start_used} km already on this tank` : "Full tank"}
      </StopRow>
      {f.stops.map((s, i) => (
        <Fragment key={i}>
        {visits.filter((v) => v.km <= s.km && v.km > (f.stops[i - 1]?.km ?? -1)).map(visitRow)}
        <StopRow icon="fuel" title={`Refuel: ${stopName(s.name)}`} right={<NavigateIcon place={s} label={`Fuel: ${stopName(s.name)}`} />}>
          <p>{i ? `${s.gap_km} km further` : f.start_used ? `${s.km} km from the start, ${s.gap_km} km on this tank` : `${s.km} km from the start`}{s.pinned ? ", your choice" : ""}</p>
          {inSpot(s, blocked) && <p className="font-semibold text-alert">Reported closed or without fuel</p>}
          {s.warn && <p className="font-semibold text-alert">Beyond your bike&apos;s range</p>}
          {s.for_next_day && <p className="font-semibold text-[#854d0e]">Fill up here: no fuel found in {to}</p>}
          <Link href={`${base}/stop/${i}`} className="lnk !text-[15px]">Skip or swap</Link>
        </StopRow>
        </Fragment>
      ))}
      {visits.filter((v) => v.km > (f.stops[f.stops.length - 1]?.km ?? -1)).map(visitRow)}
      <StopRow last icon={stay ? "bed" : "flag"} title={to} right={<NavigateIcon place={leg.to_place} label={to} />}>
        <p>{f.stops.length ? `${f.final_gap_km} km further` : `${f.route_km} km, no fuel stop needed`}{stay ? `, ${days(daysBetween(stay.check_in, stay.check_out), "night")}${stay.accommodation ? `, ${stay.accommodation}` : ""}` : ""}</p>
        {f.dest_fuel === false ? <p className="font-semibold text-[#854d0e]">No fuel found there</p> : f.dest_fuel === null ? null : <p>Fill up when you arrive</p>}
      </StopRow>
    </ol>
    {stay && start && <FixedMark key={`${stay.fixed}`} stayId={stay.id} place={to} days={stayDays(start, stay.check_in, stay.check_out)} on={stay.fixed} />}
    </>
  );
}
