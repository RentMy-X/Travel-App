import { Fragment } from "react";
import Link from "next/link";
import { mapsLink } from "@/lib/geo";
import type { FuelPlan, Leg, Stay } from "@/lib/types";
import type { Crossing } from "@/lib/borders";
import { viaKm, VISIT_TEXT } from "@/lib/visits";
import { days, short, stopName } from "@/lib/tripSteps";
import { daysBetween } from "@/lib/dates";
import { inSpot, type Spot } from "@/lib/tips";
import { stayDays } from "@/lib/fixedDays";
import FindBends from "./FindBends";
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

/** A border crossing in the day's list. Country outlines are not exact, so neither is the distance. */
export const BorderRow = ({ x }: { x: Crossing }) => <StopRow icon="border" title={`Border: ${x.from} to ${x.to}`}>About {x.km} km from the start</StopRow>;

/** The longer twisty parts for the day's list: a line where each begins and one where it ends, as a fuel stop or border can lie in between. All of them (Jesse, Dec 26). */
export function bendRows(f: FuelPlan): { km: number; row: React.ReactNode }[] {
  return (f.twisty_at ?? []).flatMap(([a, b]) => [
    { km: a, row: <StopRow key={`t${a}`} icon="bend" title="Twisty road begins">{a ? `About ${a} km from the start` : "Right from the start"}, for {b - a} km</StopRow> },
    { km: b, row: <StopRow key={`e${b}`} icon="bend" title="Twisty road ends">About {b} km from the start</StopRow> },
  ]);
}

/** Said at the fill-up before a stretch with fewer stations than the app plans for. */
const LongStretch = ({ km, start }: { km: number; start?: boolean }) => <p className="font-semibold text-[#854d0e]">{start ? "Leave with a full tank" : "Fill up here"}: your next fuel is {km} km further</p>;

/** The day as a line of stops: start, fuel stops, visits, border crossings, twisty parts, and where you sleep. */
export default function DayStops({ leg, stay, base, start, blocked = [], borders = [] }: { borders?: Crossing[]; leg: Leg; stay?: Stay; base: string; start?: string; blocked?: Spot[] }) {
  const f = leg.fuel!;
  const from = short(leg.from_place.name), to = short(leg.to_place.name);
  const visits = viaKm(leg).filter((v) => v.place.visit);
  const visitRow = (v: (typeof visits)[number]) => (
    <StopRow key={`v${v.km}`} icon="map" title={`Visiting: ${short(v.place.name)}`} right={<NavigateIcon place={v.place} label={short(v.place.name)} />}>{v.km} km from the start, {VISIT_TEXT[v.place.visit!]}</StopRow>
  );
  // What comes between two fuel stops, in riding order.
  const others = [...visits.map((v) => ({ km: v.km, row: visitRow(v) })), ...borders.map((x) => ({ km: x.km, row: <BorderRow key={`b${x.km}`} x={x} /> })), ...bendRows(f)].sort((a, b) => a.km - b.km);
  const between = (i: number) => others.filter((o) => o.km > (f.stops[i - 1]?.km ?? -1) && o.km <= (f.stops[i]?.km ?? Infinity));
  const further = (i: number, km: number) => `${km} km ${between(i).length ? "after you refuel" : "further"}`;
  return (
    <>
    {!f.twisty_at && f.twisty_km !== 0 && <FindBends legId={leg.id} />}
    <ol>
      {leg.from_place.visit && <StopRow icon="map" title={`Visiting: ${from}`}>Before you leave, {VISIT_TEXT[leg.from_place.visit]}</StopRow>}
      <StopRow icon="flag" title={<a href={mapsLink(leg.from_place)} target="_blank" rel="noreferrer">Start in {from}</a>}>
        {f.start_used ? `No fuel in ${from}: you leave with about ${f.start_used} km already on this tank` : f.start_long_km ? null : "Full tank"}
        {f.start_long_km && <LongStretch km={f.start_long_km} start />}
      </StopRow>
      {f.stops.map((s, i) => (
        <Fragment key={i}>
        {between(i).map((o) => o.row)}
        <StopRow icon="fuel" title={`Refuel: ${stopName(s.name)}`} right={<NavigateIcon place={s} label={`Fuel: ${stopName(s.name)}`} />}>
          <p>{i ? further(i, s.gap_km) : f.start_used ? `${s.km} km from the start, ${s.gap_km} km on this tank` : `${s.km} km from the start`}{s.pinned ? ", your choice" : ""}</p>
          {inSpot(s, blocked) && <p className="font-semibold text-alert">Reported closed or without fuel</p>}
          {s.warn && <p className="font-semibold text-alert">Beyond your bike&apos;s range</p>}
          {s.long_km && !s.for_next_day && <LongStretch km={s.long_km} />}
          {s.for_next_day && <p className="font-semibold text-[#854d0e]">Fill up here: no fuel found in {to}</p>}
          <Link href={`${base}/stop/${i}`} className="lnk !text-[15px]">Skip or swap</Link>
        </StopRow>
        </Fragment>
      ))}
      {between(f.stops.length).map((o) => o.row)}
      <StopRow last icon={stay ? "bed" : "flag"} title={to} right={<NavigateIcon place={leg.to_place} label={to} />}>
        <p>{f.stops.length ? further(f.stops.length, f.final_gap_km) : `${f.route_km} km, no fuel stop needed`}{stay ? `, ${days(daysBetween(stay.check_in, stay.check_out), "night")}${stay.accommodation ? `, ${stay.accommodation}` : ""}` : ""}</p>
        {f.dest_fuel === false ? <p className="font-semibold text-[#854d0e]">No fuel found there</p> : f.dest_fuel === null ? null : <p>Fill up when you arrive</p>}
      </StopRow>
    </ol>
    {stay && start && <FixedMark key={`${stay.fixed}`} stayId={stay.id} place={to} days={stayDays(start, stay.check_in, stay.check_out)} on={stay.fixed} />}
    </>
  );
}
