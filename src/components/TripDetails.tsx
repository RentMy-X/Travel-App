"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useWork } from "@/lib/useWork";
import { saveSleepAndPlans, setCamping, setGroup, setSupportVehicle } from "@/app/actions";
import type { Vehicle } from "@/lib/types";
import { isUndated } from "@/lib/dates";
import { RowBody } from "./Screen";
import Option from "./Option";
import ChangeTrip from "./ChangeTrip";
import RenameTrip from "./RenameTrip";
import MoveTrip from "./MoveTrip";
import NewTowns from "./NewTowns";
import TripBike from "./TripBike";
import { Busy } from "./Spinner";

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
      <p className="muted">Items that fit are added to your packing list, and clothing follows. Nothing is taken off the list.</p>
    </div>
  );
}

function Support({ tripId, current, cars, onDone }: { tripId: number; current: number | null; cars: Vehicle[]; onDone: () => void }) {
  const [pick, setPick] = useState(current == null ? "" : String(current));
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  const was = current == null ? "" : String(current);
  return (
    <div className="space-y-3">
      <select className="input" aria-label="Support vehicle" value={pick} disabled={pending} onChange={(e) => setPick(e.target.value)}>
        <option value="">No support vehicle</option>
        {cars.map((v) => <option key={v.id} value={String(v.id)}>{v.name}</option>)}
      </select>
      <p className="muted">{pick ? "It only changes packing: what goes on the bike and what goes in the vehicle." : was ? "Everything goes on the bike. List items that are too big for it are hidden." : "Choose one if a vehicle comes along."}</p>
      <button type="button" className="btn w-full" disabled={pending || pick === was}
        onClick={() => run(async () => { setError(null); const r = await setSupportVehicle(tripId, pick ? +pick : null); if (r.error) setError(r.error); else onDone(); })}>
        {pending ? <Busy>Saving…</Busy> : "Save"}
      </button>
      {error && <p className="font-semibold text-alert">{error}</p>}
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

type Pace = { value: "leisurely" | "longer"; leisurely: number; longer: number; replans: boolean; asks: boolean };
/** Leisurely or longer days. Shorter days get new towns by themselves (`replans`); for longer days the app asks (`asks`). */
function PaceForm({ tripId, pace, onDone }: { tripId: number; pace: Pace; onDone: () => void }) {
  const [pick, setPick] = useState(pace.value);
  const [few, setFew] = useState(false);
  const slower = pick === "leisurely" && pick !== pace.value && pace.replans;
  if (few) return <p>Saved. There were too few towns on the way for shorter days, so your towns stayed. Days that are too long are marked.</p>;
  return (
    <ChangeTrip tripId={tripId} change={{ pace: pick }} undo="Keep my pace as it was" onUndo={() => setPick(pace.value)}
      busyText={slower ? "Planning your route again for shorter days. This can take a couple of minutes…" : "Saving…"} onDone={(f) => (f ? setFew(true) : onDone())}>
      {(save) => (
        <div className="space-y-3">
          <Option on={pick === "leisurely"} pick={() => setPick("leisurely")} title="Leisurely" sub={`Up to ${pace.leisurely} km a day`} />
          <Option on={pick === "longer"} pick={() => setPick("longer")} title="Longer days" sub={`Up to ${pace.longer} km a day`} />
          {slower && <p className="muted">The app will choose new overnight towns that are closer together. Your destination, rest days and towns you chose yourself stay.</p>}
          {pick === "longer" && pick !== pace.value && pace.asks && <p className="muted">After saving, the app asks whether you want new towns.</p>}
          <button type="button" className="btn w-full" disabled={pick === pace.value} onClick={save}>Save</button>
        </div>
      )}
    </ChangeTrip>
  );
}

/** The trip's own details, one line each; a tap opens the form for that line. */
export default function TripDetails(p: {
  tripId: number; name: string; start: string; end: string; dates: string; edit?: string;
  bike: Vehicle | null; bikes: Vehicle[] | null; dayKm: number;
  support: { id: number | null; name: string; cars: Vehicle[] } | null;
  stays: Sleep[]; activities: string[]; accommodations: string[]; allActivities: string[];
  month: number | null; pace: Pace | null; shorter: Record<string, number>; group: boolean; camping: boolean | null;
  newTowns: { title: string; sub: string; after?: string } | null;
}) {
  const asked = useRef(!!p.newTowns).current; // already open when the page was opened
  const places = [...new Set(p.stays.map((s) => s.accommodation).filter(Boolean))].join(", ");
  return (
    <section>
      <Fold title="Name" sub={p.name.trim() || "Unnamed trip"} action="Rename">{(close) => <RenameTrip tripId={p.tripId} name={p.name} onDone={close} />}</Fold>
      <Fold title="Dates" sub={p.dates} action={isUndated(p.start) ? "Set" : "Change"} start={p.edit === "dates"}>{(close) => <MoveTrip key={p.start} tripId={p.tripId} start={p.start} end={p.end} month={p.month} onDone={close} />}</Fold>
      {p.bikes && (
        <Fold title="Bike" sub={p.bike ? `${p.bike.name}, ${p.dayKm} km a day` : "Not chosen yet"} start={p.edit === "bike"}>
          {() => <><TripBike tripId={p.tripId} bike={p.bike} bikes={p.bikes!} dayKm={p.dayKm} shorter={p.shorter} />{p.bike && <Link href={`/settings/vehicle/${p.bike.id}`} className="lnk">Change this bike&apos;s limits in Settings</Link>}</>}
        </Fold>
      )}
      {p.pace && (
        <Fold title="Pace" sub={p.pace.value === "leisurely" ? `Leisurely, up to ${p.pace.leisurely} km a day` : `Longer days, up to ${p.pace.longer} km a day`} start={p.edit === "pace"}>
          {(close) => <PaceForm tripId={p.tripId} pace={p.pace!} onDone={close} />}
        </Fold>
      )}
      {p.newTowns && (
        <div className="my-4 space-y-3.5 rounded-[18px] bg-sand p-[18px]">
          <div>
            <h2 className="mb-1 text-xl leading-tight font-bold">{p.newTowns.title}</h2>
            <p className="leading-snug">{p.newTowns.sub}</p>
          </div>
          <NewTowns tripId={p.tripId} reveal={!asked} />
          <p className="text-[15px] leading-snug text-muted">{p.newTowns.after}</p>
        </div>
      )}
      {p.pace && (
        <Fold title="Who is riding" sub={p.group ? "A group" : "Just me"}>
          {(close) => <Pick2 value={p.group} save={(v) => setGroup(p.tripId, v)} onDone={close}
            options={[{ v: false, t: "Just me", s: "Your packing list holds everything" }, { v: true, t: "A group", s: "You can split shared gear on the packing list" }]} />}
        </Fold>
      )}
      {p.support && <Fold title="Support vehicle" sub={p.support.name}>{(close) => <Support tripId={p.tripId} current={p.support!.id} cars={p.support!.cars} onDone={close} />}</Fold>}
      <Fold title="Camping" sub={p.camping == null ? "Not filled in yet" : p.camping ? "Yes, camping gear is on the packing list" : "No"} action={p.camping == null ? "Fill in" : "Change"}>
        {(close) => <Pick2 value={p.camping} save={(v) => setCamping(p.tripId, v)} onDone={close} note={p.camping ? "Gear that is already on your packing list stays there. Take off what you leave at home." : undefined}
          options={[{ v: false, t: "No", s: "Hotels, guesthouses or friends" }, { v: true, t: "Yes", s: "Tent and camping gear go on the packing list" }]} />}
      </Fold>
      <Fold title="Sleeping and activities" sub={[places, p.activities.join(", ")].filter(Boolean).join(". ") || "Not filled in yet"} action={places || p.activities.length ? "Change" : "Fill in"}>
        {(close) => <SleepAndPlans {...p} onDone={close} />}
      </Fold>
    </section>
  );
}
