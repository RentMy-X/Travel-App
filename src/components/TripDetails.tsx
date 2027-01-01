"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { setCamping, setGroup, setGroupLevel, setSupportVehicle } from "@/app/actions";
import type { RoadLike, Vehicle } from "@/lib/types";
import { type Level, levelFor, levelName, upTo } from "@/lib/levels";
import { ROADS } from "@/lib/roads";
import { SURFACE_NOTE } from "@/lib/gravel";
import { ASK_SLEEPING, sleepWord } from "@/lib/sleeping";
import { isUndated } from "@/lib/dates";
import { RowLink, Screen, ScreenHead } from "./Screen";
import type { Sleep } from "./SleepSteps";
import Option from "./Option";
import { kmOf, OwnOption } from "./OwnKm";
import { type Pace as PaceKind, ownWrong } from "@/lib/limits";
import ChangeTrip from "./ChangeTrip";
import RenameTrip from "./RenameTrip";
import MoveTrip from "./MoveTrip";
import TripBike from "./TripBike";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";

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
        <div className="space-y-2.5">
          <Option on={pick === "leisurely"} pick={() => setPick("leisurely")} title="Leisurely" sub={`Up to ${u.d(pace.leisurely)} a day`} />
          <Option on={pick === "longer"} pick={() => setPick("longer")} title="Longer days" sub={`Up to ${u.d(pace.longer)} a day`} />
          <OwnOption on={pick === "own"} pick={() => setPick("own")} value={text} onChange={(v) => { setHint(null); setText(v); }} />
          {hint && <p role="alert" className="font-semibold text-alert">{hint}</p>}
          <button type="button" className="btn w-full" disabled={same} onClick={() => (wrong ? setHint(wrong) : save())}>Save</button>
          {slower && <p className="muted">The app will choose new overnight towns that are closer together. Your destination, rest days and towns you chose yourself stay.</p>}
          {pick === "longer" && pick !== pace.value && pace.asks && <p className="muted">After saving, the app asks whether you want new towns.</p>}
          {pick === "own" && !slower && <p className="muted">The app warns you where towns are further apart than this, and avoids motorways.</p>}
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
          <Option on={pick === "tar"} pick={() => setPick("tar")} title={ROADS.tar} sub="Stays off gravel where it can" />
          <Option on={pick === "gravel"} pick={() => setPick("gravel")} title={ROADS.gravel} sub="Even when it takes longer" />
          <button type="button" className="btn w-full" disabled={pick === value} onClick={save}>Save</button>
          <p className="muted">The app plans your days again{replans ? ", with fuel stops and the towns it chose" : ", with fuel stops"}. Places you chose or fixed stay, and you can undo it. Only in Africa south of the equator. {SURFACE_NOTE}</p>
        </div>
      )}
    </ChangeTrip>
  );
}

/** The lowest level on gravel in the group, for this trip only (Jesse, Dec 27). The rider is in the group too, so it is never above their own. */
function GroupLevel({ tripId, own, group, onDone }: { tripId: number; own: Level; group: Level | null; onDone: () => void }) {
  const settings = <Link href="/settings/level" className="lnk">Change your own level in My Settings</Link>;
  if (own === "beginner") return <><p>Your own level is Beginner, so that is the lowest in the group.</p>{settings}</>;
  return (
    <>
      <Pick2 value={group && levelFor(own, group)} save={(v) => setGroupLevel(tripId, v)} onDone={onDone}
        options={upTo(own).map(({ v, t }) => ({ v, t, s: v === own ? "Your own level" : "Somebody rides at this level" }))}
        note="This is for this trip only. The days are planned for the rider with the least experience on gravel. Days that become too long are marked." />
      {settings}
    </>
  );
}

type Props = {
  tripId: number; name: string; start: string; end: string; dates: string;
  bike: Vehicle | null; bikes: Vehicle[] | null; dayKm: number;
  support: boolean | null; // null: not a motorcycle trip
  stays: Sleep[]; activities: string[];
  roads: { value: RoadLike; replans: boolean; other: number } | null; // null: none of it lies where the app can look for roads
  month: number | null; pace: Pace | null; shorter: Record<string, number>; group: boolean;
  levels: { own: Level; group: Level | null } | null; // null: not in a group, or no gravel on the way
  camping: boolean | null; fixed: string[];
  stops: string | null; // null: no stop on the way that can still change
};

/** What can be changed, each on its own screen (Jesse, Dec 29: a form that opened inside the list had its Save below the edge). */
const FORMS = { name: "Name", dates: "Dates", bike: "Bike", pace: "Pace", roads: "Tar or gravel", group: "Who is riding", level: "Lowest riding level in the group", camping: "Camping" } as const;
type Form = keyof typeof FORMS;
/** The form that ?edit= asks for, when this trip has it. */
const formOf = (p: Props, edit?: string): Form | null => (edit && edit in FORMS && { name: true, dates: true, camping: true, bike: !!p.bikes, pace: !!p.pace, group: !!p.pace, roads: !!p.roads, level: !!p.levels }[edit as Form] ? (edit as Form) : null);

function EditForm({ form, p, close }: { form: Form; p: Props; close: () => void }) {
  switch (form) {
    case "name": return <RenameTrip tripId={p.tripId} name={p.name} onDone={close} />;
    case "dates": return <MoveTrip key={p.start} tripId={p.tripId} start={p.start} end={p.end} month={p.month} fixed={p.fixed} onDone={close} />;
    case "bike": return <><TripBike tripId={p.tripId} bike={p.bike} bikes={p.bikes!} dayKm={p.dayKm} shorter={p.shorter} />{p.bike && <Link href={`/settings/vehicle/${p.bike.id}`} className="lnk">Change this bike&apos;s limits in My Settings</Link>}</>;
    case "pace": return <PaceForm tripId={p.tripId} pace={p.pace!} onDone={close} />;
    case "roads": return <RoadsForm tripId={p.tripId} value={p.roads!.value} replans={p.roads!.replans} onDone={close} />;
    case "group": return <Pick2 value={p.group} save={(v) => setGroup(p.tripId, v)} onDone={close}
      options={[{ v: false, t: "Just me", s: "Your packing list holds everything" }, { v: true, t: "A group", s: "You can split shared gear on the packing list" }]} />;
    case "level": return <GroupLevel tripId={p.tripId} own={p.levels!.own} group={p.levels!.group} onDone={close} />;
    case "camping": return <Pick2 value={p.camping} save={(v) => setCamping(p.tripId, v)} onDone={close} note={p.camping ? "With No, the camping gear comes off your packing list, except what you have already packed." : undefined}
      options={[{ v: false, t: "No", s: "Hotels, guesthouses or friends" }, { v: true, t: "Yes", s: "Tent and camping gear go on the packing list" }]} />;
  }
}

/** Trip Settings: the form that `edit` names, on a screen of its own, or else the screen with everything (`children`), with the trip's own details as `list` in it. */
export default function TripDetails({ edit, title, children, ...p }: Props & { edit?: string; title: string; children: React.ReactNode }) {
  const router = useRouter(), form = formOf(p, edit), back = `/trips/${p.tripId}/details`;
  if (!form) return children;
  return (
    <>
      <ScreenHead back={back} title={form === "level" ? "Lowest riding level" : FORMS[form]} sub={title} />
      <Screen><EditForm key={form} form={form} p={p} close={() => router.push(back)} /></Screen>
    </>
  );
}

/** The trip's own details, one line each. */
export function DetailRows(p: Props) {
  const u = useUnits();
  const places = [...new Set(p.stays.map(sleepWord).filter(Boolean))].join(", ");
  const row = (form: Form, sub: React.ReactNode, action = "Change") => <RowLink href={`/trips/${p.tripId}/details?edit=${form}`} title={FORMS[form]} sub={sub} right={<span className="font-semibold text-sea-dark">{action}</span>} />;
  return (
    <section>
      {p.stops && <RowLink href={`/trips/${p.tripId}/details/stops`} title="Stops and nights" sub={p.stops} right={<span className="font-semibold text-sea-dark">Change</span>} />}
      {row("name", p.name.trim() || "No name yet", "Rename")}
      {row("dates", p.dates, isUndated(p.start) ? "Set" : "Change")}
      {p.bikes && row("bike", p.bike ? `${p.bike.name}, ${u.d(p.dayKm)} a day` : "Not chosen yet")}
      {p.pace && row("pace", p.pace.value === "own" ? `My own maximum, up to ${u.d(Math.min(p.pace.own ?? p.pace.longer, p.pace.longer))} a day` : p.pace.value === "leisurely" ? `Leisurely, up to ${u.d(p.pace.leisurely)} a day` : `Longer days, up to ${u.d(p.pace.longer)} a day`)}
      {p.roads && row("roads", `${ROADS[p.roads.value]}${p.roads.other ? `, and ${p.roads.other === 1 ? "one day" : `${p.roads.other} days`} with a road of its own` : ""}`)}
      {p.pace && row("group", p.group ? "A group" : "Just me")}
      {p.levels && row("level", `${levelName(levelFor(p.levels.own, p.levels.group))}${levelFor(p.levels.own, p.levels.group) === p.levels.own ? ", your own level" : ", on gravel, for this trip only"}`)}
      {p.support != null && <SupportTick tripId={p.tripId} on={p.support} />}
      {row("camping", p.camping == null ? "Not filled in yet" : p.camping ? "Yes, camping gear is on the packing list" : "No", p.camping == null ? "Fill in" : "Change")}
      <RowLink href={`/trips/${p.tripId}/details/sleep`} title={ASK_SLEEPING ? "Sleeping and activities" : "Activities"} sub={[places, p.activities.join(", ")].filter(Boolean).join(". ") || "Not filled in yet"}
        right={<span className="font-semibold text-sea-dark">{places || p.activities.length ? "Change" : "Fill in"}</span>} />
    </section>
  );
}
