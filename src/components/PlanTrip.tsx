"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPlannedTrip } from "@/app/actions";
import { addDays, daysBetween, fmtDay, MONTHS } from "@/lib/dates";
import { hoursText, MAX_NIGHTS, ownWrong, type Pace, paceKm, stretchKm } from "@/lib/limits";
import { buildPlan, daysFor, roadKey, type PlanStop, type TripPlan } from "@/lib/newTrip";
import { NAME_MAX } from "@/lib/title";
import type { Place, Vehicle } from "@/lib/types";
import BikeIcon from "./BikeIcon";
import MyTripsButton from "./MyTripsButton";
import { nudge } from "./Nudge";
import Option from "./Option";
import { kmOf, OwnOption } from "./OwnKm";
import PickArea from "./PickArea";
import PlacePicker, { useTodos } from "./PlacePicker";
import { Screen, ScreenHead } from "./Screen";
import { Busy } from "./Spinner";
import StopFor, { type StopKind } from "./StopFor";
import { visitShare } from "@/lib/visits";
import { useUnits } from "./UnitsProvider";

/** The steps, one thing at a time: riders miss what is further down, so each fits on a phone without scrolling (Jesse, Dec 29). */
const NAME = 0, WHERE = 1, STOPS = 2, RIDE = 3, DATES = 4, WHO = 5;
const TITLES = ["Name and kind of trip", "Where are you riding?", "Towns and stops", "How do you like to ride?", "Do you have dates?", "Who is coming along?"];
const LATER = ["You can still go back and change this.", "You can still go back and change this.", "Nothing is fixed yet.", "Nothing is fixed yet.", "Nothing is fixed yet.", "Next you see your days, towns and fuel stops."];
const SHAPES: [TripPlan["shape"], string, string][] = [["return", "Return", "To a place and back to the start, mostly by the same route"], ["loop", "Loop", "A circle route past several places, back to the start"], ["oneway", "One way", "You end somewhere else"]];
const town = (p: Place | null | undefined) => (p ? p.name.split(",")[0] : "");
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** Extra explanation, left out on a small phone, where it would push the step off the screen. */
const ROOM = "[@media(max-height:780px)]:hidden";
/** Who finds the towns to sleep in: the app, the app with stops of the rider's own, or only the rider (Jesse, Dec 29: riders don't always know their route). */
type Towns = "app" | "both" | "own";
const DRAFT = "plan-trip-draft";
const emptyStop = (nights = 1): PlanStop => ({ place: null, nights });

/** What the rider does at a stop: ride through, visit, or sleep there, and then how many nights. */
function StopTime({ stop, onChange }: { stop: PlanStop; onChange: (p: Partial<PlanStop>) => void }) {
  const kind: StopKind = stop.nights > 0 ? "sleep" : stop.visit ?? "through";
  return (
    <>
      <StopFor town={town(stop.place)} value={kind} onChange={(k) => onChange({ nights: k === "sleep" ? Math.max(1, stop.nights) : 0, visit: k === "2h" || k === "half" ? k : undefined })} />
      {stop.nights > 0 && <Stepper label="Nights" min={1} value={stop.nights} onChange={(nights) => onChange({ nights })} />}
    </>
  );
}

function Stepper({ label, value, min = 0, zero, onChange }: { label: string; value: number; min?: number; zero?: string; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="font-semibold">{label}{value === 0 && zero && <span className="block text-[15px] font-normal text-muted">{zero}</span>}</span>
      <span className="flex shrink-0 items-center gap-1">
        <button type="button" aria-label={`${label}: one less`} className="size-12 rounded-xl border border-line text-xl disabled:opacity-40" disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
        <b className="w-9 text-center text-lg">{value}</b>
        <button type="button" aria-label={`${label}: one more`} className="size-12 rounded-xl border border-line text-xl" onClick={() => onChange(value + 1)}>＋</button>
      </span>
    </div>
  );
}

/** Stops in riding order, with what the rider does at each. `fresh`: the nights a new one starts with. `alsoBack`: each can be on the way back too. */
function Stops({ id, list, recent, min = 0, fresh = 1, alsoBack, add, onChange, onTodo }: { id: string; onTodo: (key: string, t: string | null) => void; list: PlanStop[]; recent: Place[]; min?: number; fresh?: number; alsoBack?: boolean; add?: string; onChange: (l: PlanStop[]) => void }) {
  const set = (i: number, p: Partial<PlanStop>) => onChange(list.map((s, j) => (j === i ? { ...s, ...p } : s)));
  return (
    <div className="space-y-2.5">
      {list.map((s, i) => (
        <div key={i} id={`${id}-${i}`} className="space-y-2 rounded-[14px] border border-line p-3">
          <PlacePicker label={`Stop ${i + 1}`} onTodo={(t) => onTodo(`${id}-${i}`, t)} value={s.place} recent={recent} onChange={(place) => set(i, { place })} onRemove={list.length > min ? () => onChange(list.filter((_, j) => j !== i)) : undefined} />
          {s.place && <StopTime stop={s} onChange={(x) => set(i, x)} />}
          {s.place && alsoBack && (
            <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 border-t border-line pt-2.5 font-semibold">
              <span>Also on the way back<span className="block text-[15px] font-normal text-muted">{!s.back ? "Currently only on the way there" : s.nights > 0 ? "One more night there" : s.visit ? "Visit it again" : "Ride through it again"}</span></span>
              <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={!!s.back} onChange={(e) => set(i, { back: e.target.checked })} />
            </label>
          )}
          {!s.place && list.length > min && <button type="button" className="lnk" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove this stop</button>}
        </div>
      ))}
      <button type="button" className="lnk" onClick={() => onChange([...list, emptyStop(fresh)])}>{add ?? (list.length ? "Add another stop" : "Add a stop")}</button>
    </div>
  );
}

/** Something that is on or off, with a big tick box. */
function Tick({ label, sub, on, onChange }: { label: string; sub: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-[68px] cursor-pointer items-center justify-between gap-3 py-1 text-[17px] leading-snug font-semibold">
      <span>{label}<span className="block text-[15px] font-normal text-muted">{sub}</span></span>
      <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

const KIND = {
  return: <><path d="M15 31L45 12M38 11.5L45 12L42 18.5M53 21L22 41M25 34.5L22 41L29 41.5" /><circle cx="56" cy="12" r="5" /></>,
  loop: <><path d="M12 40C2 16 24 6 34 10S62 14 58 28 32 50 12 40" /><circle cx="34" cy="10" r="4" /><circle cx="58" cy="28" r="4" /></>,
  oneway: <><path d="M12 40C22 16 38 40 50 18M43 20L50.5 17.5L52 25" /><circle cx="56" cy="12" r="5" /></>,
};
/** A small drawing of the route; the black dot is the start. */
function KindIcon({ kind }: { kind: TripPlan["shape"] }) {
  return <svg aria-hidden viewBox="0 0 68 52" className="h-[46px] w-[60px] fill-none stroke-[3] [&_circle]:fill-paper" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">{KIND[kind]}<circle cx="12" cy="40" r="5" className="!fill-ink stroke-ink" /></svg>;
}

/** Plan a trip in short steps (Jesse, Dec 25, split up further Dec 29): name and kind, where, stops, how far and when, who and what comes along. */
export default function PlanTrip({ bikes, dayKm, maxHours, recent, home }: {
  bikes: Vehicle[]; dayKm: Record<string, number>; maxHours: number; recent: Place[]; home: Place | null;
}) {
  const u = useUnits();
  const [step, setStep] = useState(0);
  const [fresh] = useState<Omit<TripPlan, "via" | "shape"> & { shape: TripPlan["shape"] | null }>({
    shape: null, // never assumed: riders missed the choice (Jesse, Dec 29)
    start: home, destination: null, suggest: true, there: [], back: [], loop: [emptyStop()],
    bikeId: bikes[0]?.id ?? null, pace: "longer", ownKm: null, dated: true, startDate: "", endDate: "", stayNights: 2, month: null,
    group: false, camping: false, support: false, name: "",
  });
  const [p, setP] = useState(fresh);
  const [via, setVia] = useState<PlanStop[]>([]);
  const [towns, setTowns] = useState<Towns | null>(null); // never assumed: riders missed it (Jesse, Dec 29)
  const stops = towns === "both" || towns === "own";
  const [pickBike, setPickBike] = useState(false);
  const [hint, setHint] = useState<string | null>(null); // Next was tapped too early: the line about it turns red
  const [todos, onTodo] = useTodos();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (x: Partial<typeof p>) => { setHint(null); setP((o) => ({ ...o, ...x })); };

  // What is filled in is kept on this phone, so leaving halfway (My Trips, a closed app) loses nothing. Gone once the trip is made.
  const [loaded, setLoaded] = useState(false);
  const [resumed, setResumed] = useState(false);
  const draft = JSON.stringify({ v: 3, p, via, towns, step, first: fresh.bikeId });
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      if (d?.p) {
        const has = (list: Vehicle[], id: unknown) => list.find((v) => String(v.id) === String(id))?.id;
        const old = !(d.v >= 2); // from before the kind of trip and the stops were steps of their own: asked again, the places stay
        // Drafts from before the visits hold only the places.
        const list = ((d.via ?? []) as (PlanStop | Place | null)[]).map((v) => (v && "nights" in v ? v : { place: v as Place | null, nights: 0 }));
        const mine = old && d.p.suggest === false; // the rider's own stops had lists of their own
        // A bike the rider didn't change follows the default bike, also when that was chosen halfway.
        setP({ ...fresh, ...d.p, ...(old ? { shape: null, suggest: d.p.shape !== "loop" || d.p.suggest !== false, there: [], back: mine && !d.sameBack ? d.p.back ?? [] : [] } : {}), bikeId: (d.first !== undefined && String(d.first) === String(d.p.bikeId) ? null : has(bikes, d.p.bikeId)) ?? fresh.bikeId });
        setVia(mine ? ((d.p.there ?? []) as PlanStop[]).map((x) => (d.sameBack ? { ...x, back: true } : x)) : list);
        setTowns(old ? null : d.v === 2 ? (d.stops == null ? null : d.stops ? "both" : "app") : d.towns ?? null); setStep(old || !d.p.name?.trim() ? NAME : Math.min(d.step ?? NAME, WHO)); setResumed(true);
      }
    } catch { /* nothing usable was kept */ }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, []);
  const untouched = JSON.stringify({ v: 3, p: fresh, via: [], towns: null, step: 0, first: fresh.bikeId });
  const keep = () => { try { if (draft === untouched) localStorage.removeItem(DRAFT); else localStorage.setItem(DRAFT, draft); } catch { /* private mode */ } };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when an answer changes
  useEffect(() => { if (loaded) keep(); }, [loaded, draft]);
  const startOver = () => { setP(fresh); setVia([]); setTowns(null); setResumed(false); go(NAME); };

  const plan: TripPlan = useMemo(() => ({
    ...p, shape: p.shape ?? "return",
    suggest: p.shape === "loop" ? p.suggest : towns !== "own",
    via: towns === "both" ? via.filter((v) => v.place) : [],
    there: towns === "own" ? via.filter((v) => v.place) : [],
    back: stops && p.shape === "return" ? p.back.filter((v) => v.place) : [],
  }), [p, via, stops, towns]);
  const built = useMemo(() => buildPlan(plan), [plan]);

  const bike = bikes.find((b) => b.id === p.bikeId) ?? null;
  const full = dayKm[String(p.bikeId)] ?? 400;
  const noOwn = p.pace === "own" ? ownWrong(p.ownKm, full, u) : null; // nothing usable filled in yet
  const limit = paceKm(full, p.pace, noOwn ? null : p.ownKm);
  // What a visit takes: a share of the day, or with the rider's own maximum only what the bike's day has no room for.
  const visitKm = (l: Parameters<typeof visitShare>[0], day: number, pace: Pace) => (pace === "own" ? Math.max(0, day - full * (1 - visitShare(l))) : visitShare(l) * day);

  // Road distance of every ride, looked up once per stretch, and once more off the motorways for the rider's own maximum. Without dates filled in, the places are enough.
  const roads = useMemo(() => {
    const b = buildPlan({ ...plan, dated: false });
    return b ? [...new Map(b.legs.map((l) => [roadKey(l), l])).values()] : [];
  }, [plan]);
  const [kms, setKms] = useState<Record<string, number | "failed">>({});
  const [hrs, setHrs] = useState<Record<string, number>>({}); // riding hours
  const asked = useRef(new Set<string>());
  const calm = p.pace === "own";
  const keyOf = (l: Parameters<typeof roadKey>[0], c = calm) => `${roadKey(l)}${c ? "|calm" : ""}`;
  useEffect(() => {
    if (step < RIDE) return;
    for (const l of roads) {
      const k = keyOf(l);
      if (asked.current.has(k)) continue;
      asked.current.add(k);
      fetch("/api/route-km", { method: "POST", body: JSON.stringify({ points: [l.from, ...l.via, l.to], calm }), signal: AbortSignal.timeout(60_000) })
        .then(async (r) => { const j = await r.json(); if (r.ok) setHrs((m) => ({ ...m, [k]: j.hours })); setKms((m) => ({ ...m, [k]: r.ok ? j.km : "failed" })); })
        .catch(() => setKms((m) => ({ ...m, [k]: "failed" })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyOf only follows calm
  }, [step, roads, calm]);

  /** What a day comes to on a ride: the km limit, or how far the hours of a day go on that road. */
  const dayOn = (l: Parameters<typeof roadKey>[0], km: number, c = calm) => { const k = keyOf(l, c), x = kms[k]; return typeof x === "number" && hrs[k] ? Math.min(km, (x * maxHours) / hrs[k]) : km; };
  const legKm = (b: NonNullable<typeof built>, c = calm) => b.legs.map((l) => kms[keyOf(l, c)]);
  const known = (list: (number | "failed" | undefined)[]): list is number[] => list.every((x) => typeof x === "number");
  const failed = roads.some((l) => kms[keyOf(l)] === "failed");
  // Riding days for a pace. The app's own towns: as many days as the road needs. Own stops: the days as typed in.
  const shapeOnly = useMemo(() => buildPlan({ ...plan, dated: false, stayNights: Math.max(1, plan.stayNights) }), [plan]);
  const ridingDays = (km: number, pace: Pace): number | null => {
    if (!shapeOnly) return null;
    const own = pace === "own", stretch = stretchKm(km, pace), list = legKm(shapeOnly, own);
    return plan.suggest && known(list) ? list.reduce((a, x, i) => { const l = shapeOnly.legs[i], d = dayOn(l, km, own); return a + daysFor(x + visitKm(l, d, pace), d, d < km ? 0 : stretch); }, 0) : null;
  };
  const ownDays = calm && !noOwn ? ridingDays(limit, "own") : null;
  const paceSub = (km: number, pace: Pace = "longer") => {
    const n = ridingDays(km, pace);
    return `Up to ${u.d(km)} or ${hoursText(maxHours)} of riding a day${n ? `. About ${plural(n, "riding day")}${p.shape === "return" ? " there and back" : ""}` : ""}`;
  };

  /** What the dates mean for the trip, or what doesn't fit. */
  const summary = ((): { text: string; warn?: boolean } | null => {
    if (!built || noOwn) return null;
    const list = legKm(built);
    const kmKnown = known(list);
    const total = daysBetween(built.start, built.end) + 1;
    if (!plan.suggest || built.direction === "sameday") {
      const perDay = new Map<string, { km: number; max: number; day: number }>();
      if (kmKnown) built.legs.forEach((l, i) => { const d = perDay.get(l.day) ?? { km: 0, max: limit, day: limit }, day = Math.min(d.day, dayOn(l, limit)); perDay.set(l.day, { km: d.km + list[i], day, max: d.max - (d.day - day) - visitKm(l, day, p.pace) }); });
      const over = [...perDay.values()].filter((x) => x.km > x.max + (x.day < limit ? 0 : stretchKm(limit, p.pace)));
      const visiting = over.some((x) => x.max < x.day), slow = over.some((x) => x.day < limit);
      if (over.length) return { warn: true, text: `${over.length === 1 ? "One riding day is" : `${over.length} riding days are`} ${visiting ? "too long with your visits" : slow ? `longer than ${u.d(limit)} or ${hoursText(maxHours)} of riding` : `longer than ${u.d(limit)}`} (the longest is ${u.d(Math.max(...over.map((x) => x.km)))}). You can go on; the app then suggests where to split ${over.length === 1 ? "it" : "them"}.` };
      const rides = new Set(built.legs.map((l) => l.day)).size;
      const later = p.dated && p.endDate && built.end > p.endDate ? ` With these nights, the trip ends on ${fmtDay(built.end)}.` : "";
      return { warn: !!later, text: built.direction === "sameday" ? "A day trip: out and back on the same day." : `${plural(total, "day")}: ${plural(rides, "riding day")} and ${plural(Math.max(0, total - rides), "day")} to rest.${later}` };
    }
    const need = noOwn ? null : ridingDays(limit, p.pace);
    if (!need) return null;
    // Nights the rider asked for, on top of the riding days: on a loop, and without dates at the destination.
    if (p.shape === "loop" || !p.dated) {
      const rest = built.stays.reduce((a, s) => a + daysBetween(s.check_in, s.check_out) - 1, 0);
      return { text: `About ${plural(need + rest, "day")}: ${plural(need, "riding day")} and ${plural(rest, "day")} to rest.` };
    }
    if (p.shape === "oneway" && !p.endDate) return { text: `About ${plural(need, "riding day")}, so you arrive around ${fmtDay(addDays(built.start, need - 1))}.` };
    if (total >= need) return { text: `${plural(total, "day")}: about ${plural(need, "riding day")} and ${plural(total - need, "day")} to rest.` };
    return { warn: true, text: `${plural(total, "day")} ${total === 1 ? "is" : "are"} ${need - total} too few for this pace. ${p.pace === "own" ? "Choose a higher maximum, or come home later." : p.pace === "leisurely" ? "Choose longer days, or come home later." : "Come home later if you can."} If you go on, the trip ends around ${fmtDay(addDays(built.start, need - 1))}.` };
  })();

  // Camping is only asked when a night away is planned (Jesse, Dec 29). While the distance isn't known, the app can't tell, and asks. A night that
  // comes later is asked about on the trip (lib/tripSteps.ts).
  const noNights = !!built && !built.stays.length && (!plan.suggest || built.direction === "sameday" || (!noOwn && ridingDays(limit, p.pace) === 1));

  // A warning about the dates must not stay hidden behind the bottom bar.
  const warning = step === DATES && summary?.warn ? summary.text : null;
  useEffect(() => { if (warning) document.getElementById("dates-note")?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [warning]);

  // What is still missing on a step, and the field to go to. With a search open: what that search waits for.
  const wait = (id: string, where: string, or: string): [string, string] => [`To go on, ${todos[id] ? `${todos[id]} ${where}` : or}`, id];
  const missing = ((): [string, string] | null => {
    if (step === NAME) {
      if (!p.name.trim()) return ["To go on, give your trip a name", "trip-name"];
      if (!p.shape) return ["To go on, choose what kind of trip it is", "trip-kind"];
    }
    if (step === WHERE) {
      if (!p.start) return wait("pick-start", "under From", "choose where you start");
      if (p.shape !== "loop" && !p.destination) return wait("pick-to", "under To", "choose where you are going");
    }
    if (step === STOPS) {
      if (p.shape !== "loop" && !towns) return ["To go on, choose who finds the towns", "stops"];
      const lists: [string, PlanStop[]][] = p.shape === "loop" ? [["loop", p.loop]] : !stops ? [] : [["via", via], ...(p.shape === "return" ? [["back", p.back] as [string, PlanStop[]]] : [])];
      for (const [id, l] of lists) { const i = l.findIndex((s) => !s.place); if (i >= 0) { const back = id === "back" ? " on the way back" : ""; return wait(`${id}-${i}`, `under Stop ${i + 1}${back}`, `choose stop ${i + 1}${back}, or remove it`); } }
      if (lists.length && !lists.some(([, l]) => l.length)) return ["To go on, add a stop or tap Choose again", "stops"];
    }
    if (step === RIDE) {
      if (!bike) return ["To go on, choose a motorcycle", "bike"];
      if (noOwn) return [noOwn, "own-km"];
    }
    if (step === DATES) {
      if (p.dated && !p.startDate) return ["To go on, choose the day you leave", "leave"];
      if (p.dated && p.shape === "return" && !p.endDate) return ["To go on, choose the day you are back home", "back-home"];
      if (p.dated && p.shape !== "loop" && p.endDate && p.endDate < p.startDate) return ["The last day is before the day you leave", "back-home"];
    }
    return null;
  })();

  /** Stops of the rider's own: the first one is there to fill in. */
  const mine = (t: Towns) => { setHint(null); setTowns(t); if (!via.length && !p.back.length) setVia([emptyStop(t === "own" ? 1 : 0)]); };
  const go = (n: number) => { setHint(null); setError(null); setStep(n); window.scrollTo(0, 0); };
  // One save at a time: a second tap while the first is still saving would make the trip twice.
  const saving = useRef(false);
  const bar = useRef<HTMLDivElement>(null);
  const next = () => {
    if (missing) {
      setHint(missing[0]);
      const el = document.getElementById(missing[1]);
      // Only when it isn't in view already: between the heading and the bar at the bottom.
      const box = el?.getBoundingClientRect();
      if (box && (box.top < 110 || box.bottom > (bar.current?.getBoundingClientRect().top ?? window.innerHeight))) el?.scrollIntoView({ behavior: "smooth", block: "center" });
      // With results waiting the keyboard would only cover them.
      if (!todos[missing[1]]) el?.querySelector("input")?.focus({ preventScroll: true });
      return;
    }
    if (step < WHO) return go(step + 1);
    if (saving.current) return;
    saving.current = true;
    setResumed(false);
    try { localStorage.removeItem(DRAFT); } catch { /* private mode */ }
    start(async () => {
      try {
        const r = await createPlannedTrip(noNights ? { ...plan, camping: null } : plan);
        if (r?.error) { setError(r.error); keep(); }
      } catch (e) {
        if (String((e as Error)?.message ?? e).includes("NEXT_REDIRECT")) throw e;
        setError("The trip couldn't be saved. If the app was just updated, reload the page and try again.");
        keep();
      } finally {
        saving.current = false;
        nudge(); // now and then React kept "Saving your trip…" on the screen, with the trip already made
      }
    });
  };

  return (
    <>
      <ScreenHead title={TITLES[step]} sub={`Step ${step + 1} of ${WHO + 1}`} {...(step ? { onBack: () => go(step - 1) } : { back: "/" })} />
      <PickArea places={[p.start, ...(p.shape === "loop" ? p.loop : stops ? [...via, ...(p.shape === "return" ? p.back : [])] : []).map((s) => s.place), p.shape === "loop" ? null : p.destination]}><Screen className="space-y-5 !pb-40 [@media(max-height:780px)]:space-y-4">
        {resumed && (
          <p className="flex items-center justify-between gap-3 rounded-[14px] bg-[#f4f4f3] px-3.5 py-1 text-[15px] leading-snug">
            <span>Your answers from last time are still here.</span><button type="button" className="lnk shrink-0" onClick={startOver}>Start over</button>
          </p>
        )}
        {step === NAME && (
          <>
            <label id="trip-name" className="block"><span className="label">Name of your trip</span>
              <input className="input" required value={p.name} maxLength={NAME_MAX} onChange={(e) => set({ name: e.target.value })} /></label>
            <section id="trip-kind" role="group" aria-label="Kind of trip" className="space-y-2.5">
              <h2 className="h2">What kind of trip is it?</h2>
              {SHAPES.map(([k, label, sub]) => <Option key={k} on={p.shape === k} pick={() => set({ shape: k, endDate: k === "loop" ? "" : p.endDate })} title={label} sub={sub} aside={<KindIcon kind={k} />} />)}
            </section>
          </>
        )}

        {step === WHERE && (
          <div className="space-y-3.5">
            <div id="pick-start"><PlacePicker label="From" onTodo={(t) => onTodo("pick-start", t)} value={p.start} recent={recent} onChange={(x) => set({ start: x })} /></div>
            {p.shape !== "loop" && <div id="pick-to"><PlacePicker label="To" onTodo={(t) => onTodo("pick-to", t)} value={p.destination} recent={recent} onChange={(x) => set({ destination: x })} /></div>}
            {p.shape === "loop" && <div className="border-y border-line"><Tick label="Suggest towns for me" sub={p.suggest ? "Where a ride is too long for one day" : "Currently only your own places"} on={p.suggest} onChange={(suggest) => set({ suggest })} /></div>}
          </div>
        )}

        {step === STOPS && (p.shape === "loop" ? (
          <section className="space-y-3">
            <h2 className="h2">Which places do you want to visit?</h2>
            <Stops id="loop" onTodo={onTodo} list={p.loop} recent={recent} min={1} onChange={(loop) => set({ loop })} />
          </section>
        ) : (
          <>
            <section id="stops" className="space-y-2.5">
              <h2 className="h2">{stops ? "Where do you want to stop?" : `Where will you stop on the way to ${town(p.destination)}?`}</h2>
              {stops ? <p className="muted">{towns === "own" ? "The app adds no other towns." : "The app finds a town for the other nights."}</p> : <>
                <Option on={towns === "app"} pick={() => { setHint(null); setTowns("app"); }} title="Suggest towns for me" sub="The app finds a town for each night" />
                <Option on={false} pick={() => mine("both")} title="Suggest towns, and add my stops" sub="Places you want to visit, sleep in or ride through" />
                <Option on={false} pick={() => mine("own")} title="I have my own stops" sub="You add them all, in order" />
              </>}
            </section>
            {stops && <Stops id="via" onTodo={onTodo} list={via} recent={recent} fresh={towns === "own" ? 1 : 0} alsoBack={p.shape === "return"} onChange={(l) => { setHint(null); setVia(l); }} />}
            {stops && p.shape === "return" && (
              <section className="space-y-3">
                {p.back.length > 0 && <h2 className="h2">Only on the way back</h2>}
                <Stops id="back" onTodo={onTodo} list={p.back} recent={recent} fresh={towns === "own" ? 1 : 0} add={p.back.length ? undefined : "Add a stop on the way back only"} onChange={(back) => set({ back })} />
              </section>
            )}
            {stops && <button type="button" className="lnk" onClick={() => { setHint(null); setTowns(null); }}>Choose again</button>}
          </>
        ))}

        {step === RIDE && (
          <>
            <section id="bike" className="border-b border-line">
              {bikes.length ? (
                <button type="button" className="row !border-t-0" aria-expanded={pickBike} disabled={bikes.length < 2} onClick={() => setPickBike(!pickBike)}>
                  <BikeIcon kind={bike?.icon} color={bike?.icon_color ?? "orange"} className="h-[33px] w-[52px] shrink-0" />
                  <span className="min-w-0 flex-1"><span className="block text-[17px] leading-snug font-semibold">{bike?.name}</span><span className="block text-[15px] text-muted">{u.d(full)} a day at most</span></span>
                  {bikes.length > 1 && <span className="font-semibold text-sea-dark">{pickBike ? "Close" : "Change"}</span>}
                </button>
              ) : <p className="py-3">You have no motorcycle in the app yet. <Link href="/settings" className="font-semibold text-sea-dark">Add one in My Settings</Link>.</p>}
              {pickBike && (
                <div className="space-y-2.5 pb-4">
                  {bikes.map((b) => <Option key={b.id} on={b.id === p.bikeId} pick={() => { set({ bikeId: b.id }); setPickBike(false); }} title={b.name} sub={`${u.d(dayKm[String(b.id)])} a day at most`} />)}
                </div>
              )}
            </section>
            <section className="space-y-2.5">
              <Option on={p.pace === "leisurely"} pick={() => set({ pace: "leisurely" })} title="Leisurely" sub={paceSub(paceKm(full, "leisurely"), "leisurely")} />
              <Option on={p.pace === "longer"} pick={() => set({ pace: "longer" })} title="Longer days" sub={paceSub(full)} />
              <OwnOption on={calm} pick={() => set({ pace: "own" })} value={p.ownKm == null ? "" : String(u.n(p.ownKm))} onChange={(v) => set({ ownKm: kmOf(v, u) })}
                noteClass={ROOM} note={<>{ownDays ? `About ${plural(ownDays, "riding day")}${p.shape === "return" ? " there and back" : ""}. ` : ""}The app avoids motorways. Where towns are further apart than this, the app warns you. You can also set this for a single day later.</>} />
              {ownDays != null && ownDays > MAX_NIGHTS && <p className="rounded-[14px] bg-sun-light px-3.5 py-3 leading-snug">The app finds towns for up to {MAX_NIGHTS} nights on one trip, and this takes about {ownDays} riding days. Choose a higher maximum, or a shorter trip.</p>}
              {roads.length > 0 && (failed ? <p className="muted">The distance could not be looked up just now. You can go on without it.</p> : roads.some((l) => !(keyOf(l) in kms)) && <p className="muted"><Busy>Working out the distance…</Busy></p>)}
            </section>
          </>
        )}

        {step === DATES && (
          <>
            <section className="space-y-2.5">
              <Option on={p.dated} pick={() => set({ dated: true })} title="Yes, I know my dates" />
              <Option on={!p.dated} pick={() => set({ dated: false })} title="Not yet" sub="Work out the route and days first" />
            </section>
            {p.dated ? (
              <div className="flex gap-3">
                <label id="leave" className="min-w-0 flex-1"><span className="label">Leave</span>
                  <input type="date" className="input" value={p.startDate} onChange={(e) => set({ startDate: e.target.value, endDate: p.endDate && e.target.value > p.endDate ? "" : p.endDate })} /></label>
                {p.shape !== "loop" && (
                  <label id="back-home" className="min-w-0 flex-1"><span className="label">{p.shape === "return" ? "Back home" : "Stay until (optional)"}</span>
                    <input type="date" className="input" min={p.startDate || undefined} value={p.endDate} onChange={(e) => set({ endDate: e.target.value })} /></label>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {p.shape === "return" && <Stepper label={`Nights in ${town(p.destination)}`} value={p.stayNights} zero="Out and back on one day" onChange={(stayNights) => set({ stayNights })} />}
                <label className="block"><span className="label">Month, if you know it (optional)</span>
                  <select className="input" value={p.month ?? ""} onChange={(e) => set({ month: e.target.value ? +e.target.value : null })}>
                    <option value="">Not sure yet</option>
                    {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                  </select></label>
                <p className="muted">Weather and your clothing plan appear once you set dates.</p>
              </div>
            )}
            {summary && <p id="dates-note" role="status" className={summary.warn ? "scroll-mb-36 rounded-[14px] bg-sun-light px-3.5 py-3 leading-snug" : "leading-snug font-semibold"}>{summary.text}</p>}
          </>
        )}

        {step === WHO && (
          <>
            <section className="space-y-2.5">
              <Option on={!p.group} pick={() => set({ group: false })} title="Just me" sub="Your packing list holds everything" />
              <Option on={p.group} pick={() => set({ group: true })} title="A group" sub="You can split shared gear on the packing list" />
            </section>
            <section className="divide-y divide-line border-y border-line">
              <Tick label="Support vehicle comes along" sub="Big items go in the vehicle" on={p.support} onChange={(support) => set({ support })} />
              {!noNights && <Tick label="Camping on the way" sub="Tent and camping gear go on the packing list" on={!!p.camping} onChange={(camping) => set({ camping })} />}
            </section>
            {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
          </>
        )}
      </Screen></PickArea>

      <div ref={bar} className="fixed inset-x-0 bottom-0 z-[1000] border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto max-w-xl px-5 py-3">
          {missing && <p role={hint ? "alert" : "status"} className={`pb-2 leading-snug font-semibold ${hint ? "text-alert" : ""}`}>{missing[0]}</p>}
          <div className="flex gap-3">
            <div className="-ml-2"><MyTripsButton /></div>
            <button type="button" className={`btn flex-1 ${missing ? "opacity-50" : ""}`} aria-disabled={!!missing} disabled={pending} onClick={next}>
              {pending ? <Busy>Saving your trip…</Busy> : step < WHO ? "Next" : "Plan my route"}
            </button>
          </div>
          {!missing && <p className={`${ROOM} pt-1.5 text-center text-[15px] text-muted`}>{LATER[step]}</p>}
        </div>
      </div>
    </>
  );
}
