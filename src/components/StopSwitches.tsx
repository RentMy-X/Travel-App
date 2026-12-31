"use client";

import { useLayoutEffect, useState } from "react";
import { type Changed, saveStops } from "@/app/actions";
import { addDays, daysBetween, fmtDay, isUndated } from "@/lib/dates";
import { type Kind, keyOf, type Stop, stopsOf, switchStops } from "@/lib/switchStops";
import type { Leg, Stay } from "@/lib/types";
import { useRouter } from "@/lib/useGo";
import { useChange } from "./Refused";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";

type L = Pick<Leg, "id" | "day" | "mode" | "from_place" | "to_place" | "via"> & { km: number | null };
type S = Pick<Stay, "id" | "place" | "check_in" | "check_out">;
/** With more stops than this, or on a small phone, each is one line that opens when tapped, so that everything stays in view. */
const OPEN = 3, SMALL = 740;
const short = (n: string) => n.split(",")[0];
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const said = (k: Kind, nights: number) => (k === "sleep" ? plural(Math.max(1, nights), "night") : k === "through" ? "ride through" : k === "2h" ? "visit, about 2 hours" : "visit, half a day");

/** Ride through, visit or sleep there, for one stop. */
function Switcher({ stop, kind, pick }: { stop: Stop; kind: Kind; pick: (k: Kind) => void }) {
  const visit = kind === "2h" || kind === "half";
  const part = (text: string, on: boolean, k: Kind, wide = "flex-1") => (
    <button type="button" aria-pressed={on} onClick={() => { if (!on) pick(k); }} className={`min-h-12 ${wide} px-1 text-[15px] font-semibold not-first:border-l not-first:border-line ${on ? "bg-ink text-white" : "bg-white"}`}>{text}</button>
  );
  return (
    <div role="group" aria-label={`What will you do in ${short(stop.place.name)}?`} className="space-y-2">
      <div className="flex overflow-hidden rounded-xl border border-line">
        {part("Ride through", kind === "through", "through")}
        {part("Visit", visit, stop.kind === "half" ? "half" : "2h", "flex-[0.7]")}
        {part("Sleep there", kind === "sleep", "sleep")}
      </div>
      {visit && (
        <div className="flex gap-2">
          {([["2h", "About 2 hours"], ["half", "Half a day"]] as const).map(([k, text]) => <button key={k} type="button" aria-pressed={kind === k} className={`chip ${kind === k ? "chip-on" : ""}`} onClick={() => pick(k)}>{text}</button>)}
        </div>
      )}
    </div>
  );
}

type Props = { tripId: number; sig: string; today: string; start: string; end: string; home: boolean; choosing: boolean; legs: L[]; stays: S[] };
/**
 * Every stop of a trip that exists already, and what a switch does to its days before it is saved (Jesse, Dec 30).
 * Other days (`sig`) start afresh, without switches made for the old ones. Why that happened is kept here, so that the reload doesn't take it away.
 */
export default function StopSwitches(p: Props) {
  const [old, setOld] = useState(false);
  return (
    <>
      {old && <p role="alert" className="font-semibold text-alert">This trip was changed in the meantime, so nothing was saved. These are its stops as they are. Please choose again.</p>}
      <Switches key={p.sig} {...p} setOld={setOld} />
    </>
  );
}

function Switches({ tripId, sig, today, start, end, home, choosing, legs, stays, setOld }: Props & { setOld: (old: boolean) => void }) {
  const u = useUnits(), router = useRouter();
  const [picked, setPicked] = useState<Record<string, Kind>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [small, setSmall] = useState(false);
  useLayoutEffect(() => setSmall(window.innerHeight < SMALL), []);
  const { pending, run, note } = useChange();
  const stops = choosing ? [] : stopsOf(legs, today);
  if (!stops.length) return <p>{choosing ? "The app is still choosing your towns. You can change your stops after that." : "There are no stops on the way that can still change. You can add one with “Add days or a stop” on the Route screen."}</p>;

  const kindNow = (s: Stop) => picked[keyOf(s)] ?? s.kind;
  const switches = stops.filter((s) => kindNow(s) !== s.kind).map((s) => ({ leg: s.leg, at: s.at, kind: kindNow(s) }));
  const plan = switchStops(legs, stays, switches, today);
  const was = daysBetween(start, end) + 1, days = was + plan.shift, n = Math.abs(plan.shift);
  // The longest ride that is made of whole days: its km are known before it is planned.
  const kmOf = (id: string) => legs.find((l) => String(l.id) === id)?.km;
  const joined = plan.legs.flatMap((l) => (l.whole && l.whole.length > 1 && l.whole.every((id) => kmOf(id) != null) ? [{ l, km: l.whole.reduce((a, id) => a + kmOf(id)!, 0) }] : []))
    .sort((a, b) => b.km - a.km)[0];
  const text = [
    plan.shift ? `The trip takes ${plural(days, "day")} instead of ${was}${joined && days === 1 ? `, about ${u.d(joined.km)}` : ""}.` : "Your dates stay the same.",
    joined && days > 1 ? `${short(joined.l.from.name)} to ${short(joined.l.to.name)} becomes one ride of about ${u.d(joined.km)}.` : "",
    plan.shift && !isUndated(start) ? `${home ? "You are home" : "It ends"} on ${fmtDay(addDays(end, plan.shift), { weekday: "short", day: "numeric", month: "long" })}.` : "",
    switches.every((w) => w.kind === "2h" || w.kind === "half") && !plan.shift ? "A visit leaves less time to ride that day." : "The app tells you if a day gets too long.",
  ].filter(Boolean).join(" ");

  const save = () => run(async (anyway): Promise<Changed> => {
    const r = await saveStops(tripId, switches, sig, anyway);
    if (r.old) setOld(true);
    else if (!r.error) router.push(`/trips/${tripId}${r.days ? `?was=${r.days}&by=stops` : ""}`);
    return r;
  });
  const all = stops.length === 1 || (stops.length <= OPEN && !small);
  return (
    <>
      <div>
        {stops.map((s) => {
          const k = keyOf(s), kind = kindNow(s), changed = kind !== s.kind, name = short(s.place.name), day = `Day ${daysBetween(start, s.day) + 1}`;
          const pick = (to: Kind) => { setOld(false); setPicked({ ...picked, [k]: to }); };
          const right = changed ? `Currently ${s.kind === "sleep" ? `${said(s.kind, s.nights)} there` : said(s.kind, 0)}` : s.kind === "sleep" ? `${day}, ${said(s.kind, s.nights)}` : day;
          if (!all && open !== k) return (
            <button key={k} type="button" className="row" onClick={() => setOpen(k)}>
              <span className="min-w-0 flex-1"><span className="block text-[17px] leading-snug font-semibold">{name}</span>
                <span className="block text-[15px] leading-snug text-muted">{day}, {changed ? <b className="text-ink">{said(kind, s.nights)}</b> : said(kind, s.nights)}</span></span>
              <span className="font-semibold text-sea-dark">Change</span>
            </button>
          );
          return (
            <div key={k} className="space-y-2 border-t border-line py-2.5">
              <div className="flex items-baseline justify-between gap-2.5"><b className="min-w-0 text-[17px] leading-snug">{name}</b><span className="shrink-0 text-[15px] text-muted">{right}</span></div>
              <Switcher stop={s} kind={kind} pick={pick} />
            </div>
          );
        })}
      </div>
      {/* Always in view, also on a long list, so that nobody misses what a switch does, or Save. */}
      {switches.length > 0 && (
        <div className="sticky bottom-[calc(var(--trip-bar-h)+env(safe-area-inset-bottom))] z-10 -mx-5 space-y-2.5 bg-paper px-5 pb-4 max-h-[60vh] overflow-y-auto">
          <div role="status" className="rounded-[18px] bg-sand px-4 py-2.5">
            <h2 className="text-[17px] leading-snug font-bold">{plan.shift ? `${n === 1 ? "One night" : `${n} nights`} ${plan.shift < 0 ? "less" : "more"}` : "The same number of nights"}</h2>
            <p className="text-[15px] leading-snug">{text}</p>
          </div>
          {note}
          <button type="button" className="btn w-full" disabled={pending} onClick={save}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
        </div>
      )}
    </>
  );
}
