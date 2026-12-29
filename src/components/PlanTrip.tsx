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
import Option from "./Option";
import { kmOf, OwnOption } from "./OwnKm";
import PickArea from "./PickArea";
import PlacePicker, { useTodos } from "./PlacePicker";
import { Screen, ScreenHead } from "./Screen";
import { Busy } from "./Spinner";
import StopFor, { type StopKind } from "./StopFor";
import { visitShare } from "@/lib/visits";
import { useUnits } from "./UnitsProvider";

const TITLES = ["Where are you riding?", "How far, and when?", "Who and what comes along?"];
const SHAPES: [TripPlan["shape"], string][] = [["return", "Return"], ["loop", "Loop"], ["oneway", "One way"]];
const town = (p: Place | null | undefined) => (p ? p.name.split(",")[0] : "");
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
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

/** The rider's own stops, in riding order, with the nights at each. */
function Stops({ id, list, recent, min = 0, onChange, onTodo }: { id: string; onTodo: (key: string, t: string | null) => void; list: PlanStop[]; recent: Place[]; min?: number; onChange: (l: PlanStop[]) => void }) {
  const set = (i: number, p: Partial<PlanStop>) => onChange(list.map((s, j) => (j === i ? { ...s, ...p } : s)));
  return (
    <div className="space-y-4">
      {list.map((s, i) => (
        <div key={i} id={`${id}-${i}`} className="space-y-2.5 rounded-[14px] border border-line p-3.5">
          <PlacePicker label={`Stop ${i + 1}`} onTodo={(t) => onTodo(`${id}-${i}`, t)} value={s.place} recent={recent} onChange={(place) => set(i, { place })} onRemove={list.length > min ? () => onChange(list.filter((_, j) => j !== i)) : undefined} />
          {s.place && <StopTime stop={s} onChange={(x) => set(i, x)} />}
          {!s.place && list.length > min && <button type="button" className="lnk" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove this stop</button>}
        </div>
      ))}
      <button type="button" className="lnk" onClick={() => onChange([...list, emptyStop()])}>Add a stop</button>
    </div>
  );
}

/** Plan a trip in three short steps (Jesse, Dec 25): where, how far and when, who and what comes along. */
export default function PlanTrip({ bikes, dayKm, maxHours, recent, home }: {
  bikes: Vehicle[]; dayKm: Record<string, number>; maxHours: number; recent: Place[]; home: Place | null;
}) {
  const u = useUnits();
  const [step, setStep] = useState(0);
  const [fresh] = useState<Omit<TripPlan, "via">>({
    shape: "return", start: home, destination: null, suggest: true, there: [emptyStop()], back: [], loop: [emptyStop()],
    bikeId: bikes[0]?.id ?? null, pace: "longer", ownKm: null, dated: true, startDate: "", endDate: "", stayNights: 2, month: null,
    group: false, camping: false, support: false, name: "",
  });
  const [p, setP] = useState(fresh);
  const [via, setVia] = useState<PlanStop[]>([]);
  const [sameBack, setSameBack] = useState(false); // never assumed (Jesse, Dec 26)
  const [pickBike, setPickBike] = useState(false);
  const [hint, setHint] = useState<string | null>(null); // Next was tapped too early: the line about it turns red
  const [todos, onTodo] = useTodos();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (x: Partial<typeof p>) => { setHint(null); setP((o) => ({ ...o, ...x })); };

  // What is filled in is kept on this phone, so leaving halfway (My Trips, a closed app) loses nothing. Gone once the trip is made.
  const [loaded, setLoaded] = useState(false);
  const [resumed, setResumed] = useState(false);
  const draft = JSON.stringify({ p, via, sameBack, step });
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      if (d?.p) {
        const has = (list: Vehicle[], id: unknown) => list.find((v) => String(v.id) === String(id))?.id;
        setP({ ...fresh, ...d.p, bikeId: has(bikes, d.p.bikeId) ?? fresh.bikeId });
        // Drafts from before the visits hold only the places.
        setVia(((d.via ?? []) as (PlanStop | Place | null)[]).map((v) => (v && "nights" in v ? v : { place: v as Place | null, nights: 0 }))); setSameBack(d.sameBack ?? false); setStep(d.p.name?.trim() ? d.step ?? 0 : 0); setResumed(true);
      }
    } catch { /* nothing usable was kept */ }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, []);
  const untouched = JSON.stringify({ p: fresh, via: [], sameBack: false, step: 0 });
  const keep = () => { try { if (draft === untouched) localStorage.removeItem(DRAFT); else localStorage.setItem(DRAFT, draft); } catch { /* private mode */ } };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when an answer changes
  useEffect(() => { if (loaded) keep(); }, [loaded, draft]);
  const startOver = () => { setP(fresh); setVia([]); setSameBack(false); setResumed(false); go(0); };

  const plan: TripPlan = useMemo(() => ({
    ...p, via: via.filter((v) => v.place),
    // Home through the same towns: one night in each, the other way round. A town is visited once, on the way there.
    back: p.shape === "return" && sameBack ? [...p.there].reverse().map((s) => ({ place: s.place, nights: Math.min(1, s.nights) })) : p.back,
  }), [p, via, sameBack]);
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
    if (step < 1) return;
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
    return p.suggest && known(list) ? list.reduce((a, x, i) => { const l = shapeOnly.legs[i], d = dayOn(l, km, own); return a + daysFor(x + visitKm(l, d, pace), d, d < km ? 0 : stretch); }, 0) : null;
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
    if (!p.suggest || built.direction === "sameday") {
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

  // A warning about the dates must not stay hidden behind the bottom bar.
  const warning = step === 1 && summary?.warn ? summary.text : null;
  useEffect(() => { if (warning) document.getElementById("dates-note")?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [warning]);

  // What is still missing on a step, and the field to go to. With a search open: what that search waits for.
  const wait = (id: string, where: string, or: string): [string, string] => [`To go on, ${todos[id] ? `${todos[id]} ${where}` : or}`, id];
  const missing = ((): [string, string] | null => {
    if (step === 0) {
      if (!p.name.trim()) return ["To go on, give your trip a name", "trip-name"];
      if (!p.start) return wait("pick-start", "under From", "choose where you start");
      if (p.shape !== "loop" && !p.destination) return wait("pick-to", "under To", "choose where you are going");
      const lists: [string, PlanStop[]][] = p.shape === "loop" ? [["loop", p.loop]] : p.suggest ? [] : [["there", p.there], ...(p.shape === "return" && !sameBack ? [["back", p.back] as [string, PlanStop[]]] : [])];
      for (const [id, l] of lists) { const i = l.findIndex((s) => !s.place); if (i >= 0) { const back = id === "back" ? " on the way back" : ""; return wait(`${id}-${i}`, `under Stop ${i + 1}${back}`, `choose stop ${i + 1}${back}, or remove it`); }; }
      const v = p.suggest && p.shape !== "loop" ? via.findIndex((x) => !x.place) : -1;
      if (v >= 0) return wait(`via-${v}`, "under On the way", "choose the town on the way, or remove it");
    }
    if (step === 1) {
      if (!bike) return ["To go on, choose a motorcycle", "bike"];
      if (noOwn) return [noOwn, "own-km"];
      if (p.dated && !p.startDate) return ["To go on, choose the day you leave", "leave"];
      if (p.dated && p.shape === "return" && !p.endDate) return ["To go on, choose the day you are back home", "back-home"];
      if (p.dated && p.shape !== "loop" && p.endDate && p.endDate < p.startDate) return ["The last day is before the day you leave", "back-home"];
    }
    return null;
  })();

  const go = (n: number) => { setHint(null); setError(null); setStep(n); window.scrollTo(0, 0); };
  // One save at a time: a second tap while the first is still saving would make the trip twice.
  const saving = useRef(false);
  const next = () => {
    if (missing) {
      setHint(missing[0]);
      const el = document.getElementById(missing[1]);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      // With results waiting the keyboard would only cover them.
      if (!todos[missing[1]]) el?.querySelector("input")?.focus({ preventScroll: true });
      return;
    }
    if (step < 2) return go(step + 1);
    if (saving.current) return;
    saving.current = true;
    setResumed(false);
    try { localStorage.removeItem(DRAFT); } catch { /* private mode */ }
    start(async () => {
      try {
        const r = await createPlannedTrip(plan);
        if (r?.error) { setError(r.error); keep(); }
      } catch (e) {
        if (String((e as Error)?.message ?? e).includes("NEXT_REDIRECT")) throw e;
        setError("The trip couldn't be saved. If the app was just updated, reload the page and try again.");
        keep();
      } finally {
        saving.current = false;
      }
    });
  };

  const seg = "min-h-[46px] flex-1 rounded-[10px] font-semibold";
  return (
    <>
      <ScreenHead title={TITLES[step]} sub={`Step ${step + 1} of 3`} {...(step ? { onBack: () => go(step - 1) } : { back: "/" })} />
      <PickArea places={[p.start, ...(p.shape === "loop" ? p.loop : [...(p.suggest ? via : p.there), ...p.back]).map((s) => s.place), p.shape === "loop" ? null : p.destination]}><Screen className="space-y-6 !pb-40">
        {resumed && (
          <p className="flex items-center justify-between gap-3 rounded-[14px] bg-[#f4f4f3] px-3.5 py-1 text-[15px] leading-snug">
            <span>Your answers from last time are still here.</span><button type="button" className="lnk shrink-0" onClick={startOver}>Start over</button>
          </p>
        )}
        {step === 0 && (
          <>
            <label id="trip-name" className="block"><span className="label">Name of your trip</span>
              <input className="input" required value={p.name} maxLength={NAME_MAX} onChange={(e) => set({ name: e.target.value })} /></label>
            <div role="group" aria-label="Kind of trip" className="flex gap-1 rounded-[13px] bg-[#f1f1f0] p-1">
              {SHAPES.map(([k, label]) => <button key={k} type="button" aria-pressed={p.shape === k} onClick={() => set({ shape: k, endDate: k === "loop" ? "" : p.endDate })} className={`${seg} ${p.shape === k ? "bg-white text-ink" : "text-muted"}`}>{label}</button>)}
            </div>
            <div className="space-y-3.5">
              <div id="pick-start"><PlacePicker label="From" onTodo={(t) => onTodo("pick-start", t)} value={p.start} recent={recent} onChange={(x) => set({ start: x })} /></div>
              {p.shape !== "loop" && <div id="pick-to"><PlacePicker label="To" onTodo={(t) => onTodo("pick-to", t)} value={p.destination} recent={recent} onChange={(x) => set({ destination: x })} /></div>}
            </div>
            {p.shape === "loop" && (
              <section className="space-y-3">
                <h2 className="h2">Which places do you want to visit?</h2>
                <Stops id="loop" onTodo={onTodo} list={p.loop} recent={recent} min={1} onChange={(loop) => set({ loop })} />
              </section>
            )}
            <section className="space-y-2.5">
              <h2 className="h2">{p.shape === "loop" ? "And if the ride between them is long?" : "Where will you sleep on the way?"}</h2>
              <Option on={p.suggest} pick={() => set({ suggest: true })} title="Suggest towns for me" sub={p.shape === "loop" ? "The app adds a town for the night where needed" : "The app finds a town for each night"} />
              <Option on={!p.suggest} pick={() => set({ suggest: false })} title={p.shape === "loop" ? "Only my own stops" : "I have my own stops"} sub={p.shape === "loop" ? "Nothing is added" : "You add them, in order"} />
            </section>
            {!p.suggest && p.shape !== "loop" && (
              <section className="space-y-3">
                <h2 className="h2">{p.shape === "return" ? "On the way there" : "Your stops"}</h2>
                <Stops id="there" onTodo={onTodo} list={p.there} recent={recent} onChange={(there) => set({ there })} />
                {p.shape === "return" && (
                  <>
                    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 border-t border-line pt-3 font-semibold">
                      <span>Same towns on the way back<span className="block text-[15px] font-normal text-muted">{sameBack ? "One night in each" : "Currently only on the way there"}</span></span>
                      <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={sameBack} onChange={(e) => { setHint(null); setSameBack(e.target.checked); }} />
                    </label>
                    {!sameBack && <><div><h2 className="h2">On the way back</h2>{!p.back.length && <p className="muted">Straight home, unless you add stops.</p>}</div><Stops id="back" onTodo={onTodo} list={p.back} recent={recent} onChange={(back) => set({ back })} /></>}
                  </>
                )}
              </section>
            )}
            {p.suggest && p.shape !== "loop" && (
              <div className="space-y-3">
                {via.map((v, i) => (
                  <div key={i} id={`via-${i}`} className="space-y-2.5 rounded-[14px] border border-line p-3.5">
                    <PlacePicker label="On the way" onTodo={(t) => onTodo(`via-${i}`, t)} value={v.place} recent={recent} onRemove={() => setVia(via.filter((_, j) => j !== i))} onChange={(place) => { setHint(null); setVia(via.map((y, j) => (j === i ? { ...y, place } : y))); }} />
                    {v.place && <StopTime stop={v} onChange={(x) => { setHint(null); setVia(via.map((y, j) => (j === i ? { ...y, ...x } : y))); }} />}
                    {v.place && p.shape === "return" && (
                      <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 border-t border-line pt-2.5 font-semibold">
                        <span>Also on the way back<span className="block text-[15px] font-normal text-muted">{!v.back ? "Currently only on the way there" : v.nights > 0 ? "One more night there" : v.visit ? "Visit it again" : "Ride through it again"}</span></span>
                        <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={!!v.back} onChange={(e) => setVia(via.map((y, j) => (j === i ? { ...y, back: e.target.checked } : y)))} />
                      </label>
                    )}
                    {!v.place && <button type="button" className="lnk" onClick={() => { setHint(null); setVia(via.filter((_, j) => j !== i)); }}>Remove</button>}
                  </div>
                ))}
                <button type="button" className="lnk" onClick={() => setVia([...via, emptyStop(0)])}>Add a town to visit or ride through</button>
              </div>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <section id="bike" className="border-b border-line">
              {bikes.length ? (
                <button type="button" className="row !border-t-0" aria-expanded={pickBike} disabled={bikes.length < 2} onClick={() => setPickBike(!pickBike)}>
                  <BikeIcon kind={bike?.icon} color={bike?.icon_color ?? "orange"} className="h-[33px] w-[52px] shrink-0" />
                  <span className="min-w-0 flex-1"><span className="block text-[17px] leading-snug font-semibold">{bike?.name}</span><span className="block text-[15px] text-muted">{u.d(full)} a day at most</span></span>
                  {bikes.length > 1 && <span className="font-semibold text-sea-dark">{pickBike ? "Close" : "Change"}</span>}
                </button>
              ) : <p className="py-3">You have no motorcycle in the app yet. <Link href="/settings" className="font-semibold text-sea-dark">Add one in Settings</Link>.</p>}
              {pickBike && (
                <div className="space-y-2.5 pb-4">
                  {bikes.map((b) => <Option key={b.id} on={b.id === p.bikeId} pick={() => { set({ bikeId: b.id }); setPickBike(false); }} title={b.name} sub={`${u.d(dayKm[String(b.id)])} a day at most`} />)}
                </div>
              )}
            </section>
            <section className="space-y-2.5">
              <h2 className="h2">How do you like to ride?</h2>
              <Option on={p.pace === "leisurely"} pick={() => set({ pace: "leisurely" })} title="Leisurely" sub={paceSub(paceKm(full, "leisurely"), "leisurely")} />
              <Option on={p.pace === "longer"} pick={() => set({ pace: "longer" })} title="Longer days" sub={paceSub(full)} />
              <OwnOption on={calm} pick={() => set({ pace: "own" })} value={p.ownKm == null ? "" : String(u.n(p.ownKm))} onChange={(v) => set({ ownKm: kmOf(v, u) })}
                note={<>{ownDays ? `About ${plural(ownDays, "riding day")}${p.shape === "return" ? " there and back" : ""}. ` : ""}Where towns are further apart than this, the app warns you. The app avoids motorways. You can also set this for a single day later.</>} />
              {ownDays != null && ownDays > MAX_NIGHTS && <p className="rounded-[14px] bg-sun-light px-3.5 py-3 leading-snug">The app finds towns for up to {MAX_NIGHTS} nights on one trip, and this takes about {ownDays} riding days. Choose a higher maximum, or a shorter trip.</p>}
              {p.suggest && roads.length > 0 && (failed ? <p className="muted">The distance could not be looked up just now. You can go on without it.</p> : roads.some((l) => !(keyOf(l) in kms)) && <p className="muted"><Busy>Working out the distance…</Busy></p>)}
            </section>
            <section className="space-y-2.5">
              <h2 className="h2">Do you have dates?</h2>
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
                {p.shape === "return" && <Stepper label={`Nights in ${town(p.destination)}`} value={p.stayNights} zero={plan.suggest || !built || built.direction === "sameday" ? "Out and back on one day" : "Turn around there"} onChange={(stayNights) => set({ stayNights })} />}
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

        {step === 2 && (
          <>
            <section className="space-y-2.5">
              <h2 className="h2">Who is riding?</h2>
              <Option on={!p.group} pick={() => set({ group: false })} title="Just me" sub="Your packing list holds everything" />
              <Option on={p.group} pick={() => set({ group: true })} title="A group" sub="You can split shared gear on the packing list" />
            </section>
            <section className="space-y-2.5">
              <h2 className="h2">Will you camp?</h2>
              <Option on={!p.camping} pick={() => set({ camping: false })} title="No" sub="Hotels, guesthouses or friends" />
              <Option on={p.camping} pick={() => set({ camping: true })} title="Yes" sub="Tent and camping gear go on the packing list" />
            </section>
            <section className="border-y border-line py-1">
              <label className="flex min-h-16 cursor-pointer items-center justify-between gap-3 text-[17px] font-semibold">
                <span>Support vehicle comes along<span className="block text-[15px] font-normal text-muted">Big items go in the vehicle</span></span>
                <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={p.support} onChange={(e) => set({ support: e.target.checked })} />
              </label>
            </section>
            {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
          </>
        )}
      </Screen></PickArea>

      <div className="fixed inset-x-0 bottom-0 z-[1000] border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto max-w-xl px-5 py-3">
          {missing && <p role={hint ? "alert" : "status"} className={`pb-2 leading-snug font-semibold ${hint ? "text-alert" : ""}`}>{missing[0]}</p>}
          <div className="flex gap-3">
            <div className="-ml-2"><MyTripsButton /></div>
            <button type="button" className={`btn flex-1 ${missing ? "opacity-50" : ""}`} aria-disabled={!!missing} disabled={pending} onClick={next}>
              {pending ? <Busy>Saving your trip…</Busy> : step < 2 ? "Next" : "Plan my route"}
            </button>
          </div>
          {!missing && <p className="pt-1.5 text-center text-[15px] text-muted">{["You can change all of this later.", "Nothing is fixed yet.", "Next you see your days, towns and fuel stops."][step]}</p>}
        </div>
      </div>
    </>
  );
}
