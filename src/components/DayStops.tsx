import { Fragment } from "react";
import Link from "next/link";
import { mapsLink } from "@/lib/geo";
import type { FuelPlan, Leg, Stay } from "@/lib/types";
import type { Crossing } from "@/lib/borders";
import { OTHER_APPS } from "@/lib/nav";
import { viaKm, VISIT_TEXT } from "@/lib/visits";
import { days, short, stopName } from "@/lib/tripSteps";
import { daysBetween } from "@/lib/dates";
import { inSpot, type Spot } from "@/lib/tips";
import { stayDays } from "@/lib/fixedDays";
import { gravelText, partText, SURFACE_NOTE, unknownKm, gravelKm, type Part } from "@/lib/gravel";
import { BendList, FoldButton, type Fold } from "./BendList";
import FixedMark from "./FixedMark";
import Icon, { type IconName } from "./Icon";
import { NavigateIcon, StretchIcon } from "./Navigate";

const FOLDED = { bends: "hidden group-data-[bends=on]/list:flex", gravel: "hidden group-data-[gravel=on]/list:flex" };

export function StopRow({ icon, title, children, right, last = false, fold }: { fold?: Fold; icon: IconName; title: React.ReactNode; children?: React.ReactNode; right?: React.ReactNode; last?: boolean }) {
  return (
    <li className={`relative ${fold ? FOLDED[fold] : "flex"} min-h-[60px] gap-3.5 pb-3`}>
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

const stretchHref = (base: string, from: number, to: number, is: string, today: boolean) => `${base}/stretch?from=${from}&to=${to}&is=${is}${today ? "&back=today" : ""}`;

/** The longer twisty parts for the day's list, all of them (Jesse, Dec 26), in one line each with a button that shows that part on our own map (Jesse, Dec 28). `base`: the day's address. */
export function bendRows(f: FuelPlan, base: string, today = false): { km: number; row: React.ReactNode }[] {
  return (f.twisty_at ?? []).map(([a, b]) => ({
    km: a, row: <StopRow fold="bends" key={`t${a}`} icon="bend" title={`${b - a} km of twisty road`} right={<StretchIcon href={stretchHref(base, a, b, "twisty", today)} label={`the twisty road from ${a} to ${b} km`} />}>{a ? `From ${a} to ${b} km` : `Right from the start, to ${b} km`}</StopRow>,
  }));
}

/** The twisty road of the day in one line, with the button that shows or hides the parts in the list. */
export function BendSummary({ f }: { f: FuelPlan }) {
  const at = f.twisty_at ?? [], n = at.length;
  if (!n) return null;
  return <StopRow icon="bend" title="Twisty road" right={<FoldButton of="bends" />}>{at.reduce((s, [a, b]) => s + b - a, 0)} km in {n === 1 ? "one stretch" : `${n} stretches`}</StopRow>;
}

/**
 * The gravel road of the day, road with an unknown surface, and what the rider said about it, for the day's list (Jesse, Dec 27). Each
 * opens on our own map, and a rider who knows the road can say what it is like. `base`: the day's address.
 */
export function gravelRows(f: FuelPlan, base: string, today = false): { km: number; row: React.ReactNode }[] {
  const s = f.surface;
  if (!s) return [];
  const row = (key: string, icon: IconName, title: string, p: [number, number, number?], ask: string, is: string) => ({
    km: p[0], row: (
      <StopRow fold="gravel" key={key} icon={icon} title={title} right={<StretchIcon href={stretchHref(base, p[0], p[1], is, today)} label={`the road from ${p[0]} to ${p[1]} km`} />}>
        <p>{partText(p)}</p>
        <Link href={`${base}/road?${today ? "back=today&" : ""}from=${p[0]}&to=${p[1]}&is=${is}`} className="lnk !text-[15px]">{ask}</Link>
      </StopRow>
    ),
  });
  // What the rider said is tar isn't in the other two lists any more; this way it can still be changed.
  return [
    ...s.gravel.map((p: Part) => row(`g${p[0]}`, "gravel", `${p[2]} km of gravel road`, p, "Not right?", "gravel")),
    ...s.unknown.map((p: Part) => row(`u${p[0]}`, "ask", `${p[2]} km, surface unknown`, p, "Do you know this road?", "unknown")),
    ...s.told.filter((t) => t.surface === "tar").map((t) => row(`o${t.id}-${t.at[0]}`, "check", `${t.at[1] - t.at[0]} km of tar, your answer`, t.at, "Change", "tar")),
  ];
}

/** The gravel road of the day in one line, with the button that shows or hides where it is. */
export function GravelSummary({ f }: { f: FuelPlan }) {
  const s = f.surface;
  if (!s || !(s.gravel.length || s.unknown.length || s.told.some((t) => t.surface === "tar"))) return null;
  return <StopRow icon={gravelKm(s) || !unknownKm(s) ? "gravel" : "ask"} title={gravelKm(s) || !unknownKm(s) ? "Gravel road" : "Road surface"} right={<FoldButton of="gravel" />}>{gravelText(s)}</StopRow>;
}
/** One short note under a list that names gravel road, or road with an unknown surface. */
export const SurfaceNote = ({ f }: { f: FuelPlan }) => (gravelKm(f.surface) || unknownKm(f.surface) ? <p className="text-[15px] leading-snug text-muted">{SURFACE_NOTE}</p> : null);

/** Said at the fill-up before a stretch with fewer stations than the app plans for. */
const LongStretch = ({ km, start }: { km: number; start?: boolean }) => <p className="font-semibold text-[#854d0e]">{start ? "Leave with a full tank" : "Fill up here"}: your next fuel is {km} km further</p>;

/** The day as a line of stops: start, fuel stops, visits, border crossings, twisty parts, and where you sleep. */
export default function DayStops({ leg, stay, base, start, blocked = [], borders = [], show }: { show: { bends: boolean; gravel: boolean }; borders?: Crossing[]; leg: Leg; stay?: Stay; base: string; start?: string; blocked?: Spot[] }) {
  const f = leg.fuel!;
  const from = short(leg.from_place.name), to = short(leg.to_place.name);
  const visits = viaKm(leg).filter((v) => v.place.visit);
  const visitRow = (v: (typeof visits)[number]) => (
    <StopRow key={`v${v.km}`} icon="map" title={`Visiting: ${short(v.place.name)}`} right={<NavigateIcon place={v.place} label={short(v.place.name)} />}>{v.km} km from the start, {VISIT_TEXT[v.place.visit!]}</StopRow>
  );
  // What comes between two fuel stops, in riding order.
  const others = [...visits.map((v) => ({ km: v.km, row: visitRow(v) })), ...borders.map((x) => ({ km: x.km, row: <BorderRow key={`b${x.km}`} x={x} /> })), ...bendRows(f, base), ...gravelRows(f, base)].sort((a, b) => a.km - b.km);
  const between = (i: number) => others.filter((o) => o.km > (f.stops[i - 1]?.km ?? -1) && o.km <= (f.stops[i]?.km ?? Infinity));
  const further = (i: number, km: number) => `${km} km ${between(i).length ? "after you refuel" : "further"}`;
  return (
    <>
    <BendList show={show}>
      {leg.from_place.visit && <StopRow icon="map" title={`Visiting: ${from}`}>Before you leave, {VISIT_TEXT[leg.from_place.visit]}</StopRow>}
      <StopRow icon="flag" title={OTHER_APPS ? <a href={mapsLink(leg.from_place)} target="_blank" rel="noreferrer">Start in {from}</a> : `Start in ${from}`}>
        {f.start_used ? `No fuel in ${from}: you leave with about ${f.start_used} km already on this tank` : f.start_long_km ? null : "Full tank"}
        {f.start_long_km && <LongStretch km={f.start_long_km} start />}
      </StopRow>
      <BendSummary f={f} />
      <GravelSummary f={f} />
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
    </BendList>
    <SurfaceNote f={f} />
    {stay && start && <FixedMark key={`${stay.fixed}`} stayId={stay.id} place={to} days={stayDays(start, stay.check_in, stay.check_out)} on={stay.fixed} />}
    </>
  );
}
