"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useWork } from "@/lib/useWork";
import { saveSleepAndPlans, setCamping, setGroup, setGroupLevel, setSupportVehicle } from "@/app/actions";
import type { RoadLike, Vehicle } from "@/lib/types";
import { type Level, levelFor, levelName, upTo } from "@/lib/levels";
import { ROADS } from "@/lib/roads";
import { SURFACE_NOTE } from "@/lib/gravel";
import type { Step } from "@/lib/tripSteps";
import { isUndated } from "@/lib/dates";
import { RowBody } from "./Screen";
import Option from "./Option";
import { kmOf, OwnOption } from "./OwnKm";
import { type Pace as PaceKind, ownWrong } from "@/lib/limits";
import ChangeTrip from "./ChangeTrip";
import RenameTrip from "./RenameTrip";
import MoveTrip from "./MoveTrip";
import NewTowns from "./NewTowns";
import TripBike from "./TripBike";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";

/** One line of Trip details that opens its own form in place. */
export function Fold({ title, sub, action = "Change", start = false, children }: { title: string; sub: React.ReactNode; action?: string; start?: boolean; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(start);
  return (
    <div>
      <button type="button" className="row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <RowBody title={title} sub={sub} right={<span className="font-semibold text-sea-dark">{open ? "Close" : action}</span>} />
      </button>
      {open && <div className="pt-1 pb-5">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Chips({ options, isOn, pick }: { options: string[]; isOn: (o: string) => boolean; pick: (o: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => <button key={o} type="button" aria-pressed={isOn(o)} className={`chip ${isOn(o) ? "chip-on" : ""}`} onClick={() => pick(o)}>{o}</button>)}
    </div>
  );
}

type Sleep = { id: number; place: string; nights: string; accommodation: string | null };

function SleepAndPlans({ tripId, stays, activities, accommodations, allActivities, onDone }: {
  tripId: number; stays: Sleep[]; activities: string[]; accommodations: string[]; allActivities: string[]; onDone: () => void;
}) {
  const [sleeps, setSleeps] = useState(stays);
  const [acts, setActs] = useState(activities);
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  const actList = [...new Set([...allActivities, ...acts])];
  const set = (id: number, accommodation: string | null) => setSleeps(sleeps.map((s) => (s.id === id ? { ...s, accommodation } : s)));
  return (
    <div className="space-y-5">
      {sleeps.map((s) => (
        <div key={s.id} className="space-y-2">
          <p className="font-semibold">{s.place} <span className="font-normal text-muted">{s.nights}</span></p>
          <Chips options={accommodations} isOn={(o) => s.accommodation === o} pick={(o) => set(s.id, s.accommodation === o ? null : o)} />
          <input className="input" aria-label={`Another kind of place in ${s.place}`} placeholder="Or type another" value={accommodations.includes(s.accommodation ?? "") ? "" : s.accommodation ?? ""} onChange={(e) => set(s.id, e.target.value || null)} />
        </div>
      ))}
      <div className="space-y-2">
        <p className="font-semibold">Anything planned?</p>
        <Chips options={actList} isOn={(o) => acts.includes(o)} pick={(o) => setActs(acts.includes(o) ? acts.filter((x) => x !== o) : [...acts, o])} />
        <div className="flex gap-2">
          <input className="input" placeholder="Add another activity" value={other} onChange={(e) => setOther(e.target.value)} />
          <button type="button" className="btn-ghost" disabled={!other.trim()} onClick={() => { setActs([...new Set([...acts, other.trim()])]); setOther(""); }}>Add</button>
        </div>
      </div>
      <button type="button" className="btn w-full" disabled={pending}
        onClick={() => run(async () => {
          setError(null);
          const r = await saveSleepAndPlans(tripId, sleeps.map(({ id, accommodation }) => ({ id, accommodation })), other.trim() ? [...acts, other.trim()] : acts);
          if (r.error) setError(r.error); else onDone();
        })}>
        {pending ? <Busy>Saving…</Busy> : "Save"}
      </button>
      {error && <p className="font-semibold text-alert">{error}</p>}
      <p className="muted">Your packing list and clothing follow. Items you have already packed stay on the list.</p>
    </div>
  );
}

/** One tick box, as in Plan a trip; it saves at once (Jesse, Dec 27). */
function SupportTick({ tripId, on }: { tripId: number; on: boolean }) {
  const [ticked, setTicked] = useState(on);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  const save = (v: boolean) => run(async () => {
    setError(null); setTicked(v);
    try { const r = await setSupportVehicle(tripId, v); if (r.error) { setTicked(!v); setError(r.error); } }
    catch { setTicked(!v); setError("Not saved. Check your connection and try again."); }
  });
  return (
    <div>
      <label className="row cursor-pointer justify-between text-[17px] font-semibold">
        Support vehicle comes along
        <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={ticked} disabled={pending} onChange={(e) => save(e.target.checked)} />
      </label>
      {error && <p role="alert" className="pb-3 font-semibold text-alert">{error}</p>}
    </div>
  );
}

/** Two answers to pick from, saved with one button. */
function Pick2<T extends string | boolean>({ value, options, note, save, onDone }: {
  value: T | null; options: { v: T; t: string; s: string }[]; note?: string; save: (v: T) => Promise<{ error?: string }>; onDone: () => void;
}) {
  const [pick, setPick] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  return (
    <div className="space-y-3">
      {options.map((o) => <Option key={o.t} on={pick === o.v} pick={() => setPick(o.v)} title={o.t} sub={o.s} />)}
      {note && <p className="muted">{note}</p>}
      <button type="button" className="btn w-full" disabled={pending || pick === null || pick === value}
        onClick={() => run(async () => { setError(null); const r = await save(pick!); if (r.error) setError(r.error); else onDone(); })}>
        {pending ? <Busy>Saving…</Busy> : "Save"}
      </button>
      {error && <p className="font-semibold text-alert">{error}</p>}
    </div>
  );
}

type Pace = { value: PaceKind; own: number | null; leisurely: number; longer: number; replansBelow: number; asks: boolean };
/** Leisurely, longer days or the rider's own maximum. Days shorter than `replansBelow` get new towns by themselves; for longer days the app asks (`asks`). */
function PaceForm({ tripId, pace, onDone }: { tripId: number; pace: Pace; onDone: () => void }) {
  const u = useUnits();
  const [pick, setPick] = useState(pace.value);
  const [few, setFew] = useState(false);
  const [text, setText] = useState(pace.own ? String(u.n(pace.own)) : "");
  const [hint, setHint] = useState<string | null>(null);
  const own = kmOf(text, u, pace.own), wrong = pick === "own" ? ownWrong(own, pace.longer, u) : null;
  const same = pick === pace.value && (pick !== "own" || own === pace.own);
  const slower = !same && !wrong && (pick === "own" ? own! : pace[pick]) < pace.replansBelow;
  if (few) return <p>Saved. There were too few towns on the way for shorter days, so your towns stayed. Days that are too long are marked.</p>;
  return (
    <ChangeTrip tripId={tripId} change={pick === "own" ? { pace: pick, own: own ?? 0 } : { pace: pick }} undo="Keep my pace as it was" onUndo={() => { setPick(pace.value); setText(pace.own ? String(u.n(pace.own)) : ""); }}
      busyText={slower ? "Planning your route again for shorter days. This can take a couple of minutes…" : "Saving…"} onDone={(f) => (f ? setFew(true) : onDone())}>
      {(save) => (
        <div className="space-y-3">
          <Option on={pick === "leisurely"} pick={() => setPick("leisurely")} title="Leisurely" sub={`Up to ${u.d(pace.leisurely)} a day`} />
          <Option on={pick === "longer"} pick={() => setPick("longer")} title="Longer days" sub={`Up to ${u.d(pace.longer)} a day`} />
          <OwnOption on={pick === "own"} pick={() => setPick("own")} value={text} onChange={(v) => { setHint(null); setText(v); }} note="Where towns are further apart than this, the app warns you. The app avoids motorways. You can also set this for a single day, under Change this day." />
          {slower && <p className="muted">The app will choose new overnight towns that are closer together. Your destination, rest days and towns you chose yourself stay.</p>}
          {pick === "longer" && pick !== pace.value && pace.asks && <p className="muted">After saving, the app asks whether you want new towns.</p>}
          <button type="button" className="btn w-full" disabled={same} onClick={() => (wrong ? setHint(wrong) : save())}>Save</button>
          {hint && <p role="alert" className="font-semibold text-alert">{hint}</p>}
        </div>
      )}
    </ChangeTrip>
  );
}

/** The roads for the whole trip (Jesse, Dec 27). `replans`: the app chooses its towns again too. */
function RoadsForm({ tripId, value, replans, onDone }: { tripId: number; value: RoadLike; replans: boolean; onDone: () => void }) {
  const [pick, setPick] = useState(value);
  const [few, setFew] = useState(false);
  if (few) return <p>Saved. There were too few towns on the way for these roads, so your towns stayed. Days that are too long are marked.</p>;
  return (
    <ChangeTrip tripId={tripId} change={{ road: pick }} undo="Keep the roads as they were" onUndo={() => setPick(value)}
      busyText={replans ? "Planning your route again on other roads. This can take a couple of minutes…" : "Saving…"} onDone={(f) => (f ? setFew(true) : onDone())}>
      {(save) => (
        <div className="space-y-3">
          <Option on={pick === "usual"} pick={() => setPick("usual")} title={ROADS.usual} sub={value === "usual" ? "What the app currently does" : "The road the map service suggests"} />
          <Option on={pick === "tar"} pick={() => setPick("tar")} title={ROADS.tar} sub="Stays off gravel where a tar road goes there too" />
          <Option on={pick === "gravel"} pick={() => setPick("gravel")} title={ROADS.gravel} sub="Picks gravel roads, even when they take longer" />
          <p className="muted">The app plans your days again: roads{replans ? ", fuel stops and the towns it chose for you" : " and fuel stops"}. Places you chose or fixed stay where they are, and you can undo it. This works in Africa south of the equator.</p>
          <p className="muted">{SURFACE_NOTE}</p>
          <button type="button" className="btn w-full" disabled={pick === value} onClick={save}>Save</button>
        </div>
      )}
    </ChangeTrip>
  );
}

/** The lowest level on gravel in the group, for this trip only (Jesse, Dec 27). The rider is in the group too, so it is never above their own. */
function GroupLevel({ tripId, own, group, onDone }: { tripId: number; own: Level; group: Level | null; onDone: () => void }) {
  const settings = <Link href="/settings/level" className="lnk">Change your own level in Settings</Link>;
  if (own === "beginner") return <><p>Your own level is Beginner, so that is the lowest in the group.</p>{settings}</>;
  return (
    <>
      <Pick2 value={group && levelFor(own, group)} save={(v) => setGroupLevel(tripId, v)} onDone={onDone}
        options={upTo(own).map(({ v, t }) => ({ v, t, s: v === own ? "Your own level" : "Somebody in the group rides at this level" }))}
        note="This is for this trip only. The days are planned for the rider with the least experience on gravel. Days that become too long are marked." />
      {settings}
    </>
  );
}

/** The trip's own details, one line each; a tap opens the form for that line. */
export default function TripDetails(p: {
  tripId: number; name: string; start: string; end: string; dates: string; edit?: string;
  bike: Vehicle | null; bikes: Vehicle[] | null; dayKm: number;
  support: boolean | null; // null: not a motorcycle trip
  stays: Sleep[]; activities: string[]; accommodations: string[]; allActivities: string[];
  roads: { value: RoadLike; replans: boolean; other: number } | null; // null: none of it lies where the app can look for roads
  month: number | null; pace: Pace | null; shorter: Record<string, number>; group: boolean;
  levels: { own: Level; group: Level | null } | null; // null: not in a group, or no gravel on the way
  camping: boolean | null;
  newTowns: Pick<Step, "title" | "sub" | "after" | "pin"> | null; fixed: string[];
}) {
  const u = useUnits();
  const asked = useRef(!!p.newTowns).current; // already open when the page was opened
  const places = [...new Set(p.stays.map((s) => s.accommodation).filter(Boolean))].join(", ");
  return (
    <section>
      <Fold title="Name" sub={p.name.trim() || "No name yet"} action="Rename">{(close) => <RenameTrip tripId={p.tripId} name={p.name} onDone={close} />}</Fold>
      <Fold title="Dates" sub={p.dates} action={isUndated(p.start) ? "Set" : "Change"} start={p.edit === "dates"}>{(close) => <MoveTrip key={p.start} tripId={p.tripId} start={p.start} end={p.end} month={p.month} fixed={p.fixed} onDone={close} />}</Fold>
      {p.bikes && (
        <Fold title="Bike" sub={p.bike ? `${p.bike.name}, ${u.d(p.dayKm)} a day` : "Not chosen yet"} start={p.edit === "bike"}>
          {() => <><TripBike tripId={p.tripId} bike={p.bike} bikes={p.bikes!} dayKm={p.dayKm} shorter={p.shorter} />{p.bike && <Link href={`/settings/vehicle/${p.bike.id}`} className="lnk">Change this bike&apos;s limits in Settings</Link>}</>}
        </Fold>
      )}
      {p.pace && (
        <Fold title="Pace" sub={p.pace.value === "own" ? `My own maximum, up to ${u.d(Math.min(p.pace.own ?? p.pace.longer, p.pace.longer))} a day` : p.pace.value === "leisurely" ? `Leisurely, up to ${u.d(p.pace.leisurely)} a day` : `Longer days, up to ${u.d(p.pace.longer)} a day`} start={p.edit === "pace"}>
          {(close) => <PaceForm tripId={p.tripId} pace={p.pace!} onDone={close} />}
        </Fold>
      )}
      {p.roads && (
        <Fold title="Tar or gravel" sub={`${ROADS[p.roads.value]}${p.roads.other ? `, and ${p.roads.other === 1 ? "one day" : `${p.roads.other} days`} with a road of its own` : ""}`} start={p.edit === "roads"}>
          {(close) => <RoadsForm tripId={p.tripId} value={p.roads!.value} replans={p.roads!.replans} onDone={close} />}
        </Fold>
      )}
      {p.newTowns && (
        <div className="my-4 rounded-[18px] bg-sand p-[18px]">
          <NewTowns tripId={p.tripId} title={p.newTowns.title} sub={p.newTowns.sub} after={p.newTowns.after} pin={p.newTowns.pin} reveal={!asked} />
        </div>
      )}
      {p.pace && (
        <Fold title="Who is riding" sub={p.group ? "A group" : "Just me"}>
          {(close) => <Pick2 value={p.group} save={(v) => setGroup(p.tripId, v)} onDone={close}
            options={[{ v: false, t: "Just me", s: "Your packing list holds everything" }, { v: true, t: "A group", s: "You can split shared gear on the packing list" }]} />}
        </Fold>
      )}
      {p.levels && (
        <Fold title="Lowest riding level in the group" sub={`${levelName(levelFor(p.levels.own, p.levels.group))}${levelFor(p.levels.own, p.levels.group) === p.levels.own ? ", your own level" : ", on gravel, for this trip only"}`} start={p.edit === "level"}>
          {(close) => <GroupLevel tripId={p.tripId} own={p.levels!.own} group={p.levels!.group} onDone={close} />}
        </Fold>
      )}
      {p.support != null && <SupportTick tripId={p.tripId} on={p.support} />}
      <Fold title="Camping" sub={p.camping == null ? "Not filled in yet" : p.camping ? "Yes, camping gear is on the packing list" : "No"} action={p.camping == null ? "Fill in" : "Change"}>
        {(close) => <Pick2 value={p.camping} save={(v) => setCamping(p.tripId, v)} onDone={close} note={p.camping ? "With No, the camping gear comes off your packing list, except what you have already packed." : undefined}
          options={[{ v: false, t: "No", s: "Hotels, guesthouses or friends" }, { v: true, t: "Yes", s: "Tent and camping gear go on the packing list" }]} />}
      </Fold>
      <Fold title="Sleeping and activities" sub={[places, p.activities.join(", ")].filter(Boolean).join(". ") || "Not filled in yet"} action={places || p.activities.length ? "Change" : "Fill in"}>
        {(close) => <SleepAndPlans {...p} onDone={close} />}
      </Fold>
    </section>
  );
}
