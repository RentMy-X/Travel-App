"use client";

import { useState } from "react";
import { useRouter } from "@/lib/useGo";
import type { Fixed } from "@/lib/fixedDays";
import { useChange } from "./Refused";
import PickArea, { type Area } from "./PickArea";
import PlacePicker, { useTodos } from "./PlacePicker";
import { Screen, ScreenHead } from "./Screen";
import { Busy } from "./Spinner";
import { addTripDays, type AddDays as AddDaysInput } from "@/app/actions";
import type { Place } from "@/lib/types";
import { ASK_SLEEPING } from "@/lib/sleeping";
import { addDays, daysBetween, fmtDay, fmtRange, isUndated } from "@/lib/dates";

export type DayStop = { legId: number; label: string; place: string; nights: number; area?: Area; after?: Fixed | null; before?: Fixed | null };

export type AddKind = "nights" | "stop" | "extend" | "earlier";

function Count({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[17px] font-semibold">{label}</span>
      <span className="flex items-center gap-2">
        <button type="button" className="btn-ghost !min-h-12 w-12 !px-0 text-xl" onClick={() => onChange(Math.max(min, value - 1))}>−</button>
        <b className="w-8 text-lg text-center">{value}</b>
        <button type="button" className="btn-ghost !min-h-12 w-12 !px-0 text-xl" onClick={() => onChange(value + 1)}>＋</button>
      </span>
    </div>
  );
}

/** One of the four ways to make a trip longer (picked on the "Add to this trip" screen). Later days move back where needed. */
export default function AddDays({ kind, back, title, sub, firstStopId, tripId, start: tripStart, end: tripEnd, today, stops, departures, endPlace, home, firstStop, accommodations }: {
  kind: AddKind; back: string; title: string; sub: string;
  firstStopId?: number | null; // the stop to start with, for extra nights
  tripId: number;
  start: string; end: string; today: string;
  stops: DayStop[]; // every arrival, for extra nights
  departures: DayStop[]; // every ride, to add a stop on it
  endPlace: string;
  home?: Place | null; // where the trip started, offered as "Home" when the trip ends somewhere else
  firstStop: string;
  accommodations: string[];
}) {
  const router = useRouter();
  const [legId, setLegId] = useState<number | null>(() => {
    // With only one to choose from it is chosen already.
    const from = kind === "nights" ? stops : kind === "stop" ? departures : [];
    return firstStopId ?? (from.length === 1 ? from[0].legId : null);
  });
  const [place, setPlace] = useState<Place | null>(null);
  const [n, setN] = useState(1);
  const [after, setAfter] = useState(0);
  const [extra, setExtra] = useState(0); // extra nights at the end place before riding on (the arrival night is always slept)
  const [stayLonger, setStayLonger] = useState(false);
  const [acc, setAcc] = useState<string | null>(null);
  const [mustBe, setMustBe] = useState(false);
  const { pending, run, note } = useChange(() => router.push(`/trips/${tripId}`));

  const [todos, onTodo] = useTodos();
  const todo = place ? null : todos.place; // looked for, but not chosen yet
  const isHome = !!home && !!place && place.name === home.name;
  const short = (n: string) => n.split(",")[0];
  // What the rider still has to choose; the save button waits for it and the line above the button says so.
  const missing =
    kind === "nights" && !legId ? "First choose where you want to stay longer."
    : kind === "stop" && !legId && !place ? "First choose the ride and the new stop."
    : kind === "stop" && !legId ? "First choose the ride, under \"On which ride?\"."
    : kind === "stop" && !place ? `First ${todo ?? "choose the new stop"}.`
    : kind === "extend" && todo ? `First ${todo}.`
    : kind === "extend" && !place && !(stayLonger && extra >= 1) ? `First choose where you ride to, or stay longer in ${endPlace}.`
    : null;
  const ready = !missing;
  // A new stop takes three short screens, so that nothing sits below the edge (Jesse, Dec 29): which ride and place, the nights, how the trip grows.
  // Without dates there is nothing to choose on the last one, so its button is on the second.
  // Staying longer has two: where and how many nights, then how the trip grows.
  const [step, setStep] = useState(0);
  const steps = kind === "stop" ? (isUndated(tripStart) ? 2 : 3) : kind === "nights" && !isUndated(tripStart) ? 2 : 1, last = step === steps - 1;
  const go = (n: number) => { setStep(n); window.scrollTo(0, 0); };
  // Extra nights or a new stop: the trip either ends later or starts earlier (not once it has started or into the past).
  const grows = kind === "nights" || kind === "stop";
  const undated = isUndated(tripStart);
  // Fixed days after the stop stay when the trip starts earlier, and those before it when it ends later.
  const at = (kind === "nights" ? stops : departures).find((s) => s.legId === legId);
  const canEarlier = !undated && tripStart > today && addDays(tripStart, -n) >= today && !at?.before;
  const fixed = grows ? at?.after : null;
  const save = (grow: "later" | "earlier" = "later") => {
      const input: AddDaysInput =
        kind === "nights" ? { kind, legId: legId!, nights: n, grow }
        : kind === "stop" ? { kind, legId: legId!, place: place!, nights: n, accommodation: acc, fixed: mustBe, grow }
        : kind === "extend" ? { kind, place, nightsBefore: place ? 1 + extra : extra, nightsAfter: place ? after : 0, accommodation: acc }
        : { kind, nights: n };
      run((anyway) => addTripDays(tripId, input, anyway));
    };


  const accChips = ASK_SLEEPING && accommodations.length > 0 && (
    <div className="flex flex-wrap gap-2">
      {accommodations.map((a) => (
        <button key={a} type="button" className={`chip ${acc === a ? "chip-on" : ""}`} onClick={() => setAcc(acc === a ? null : a)}>{a}</button>
      ))}
    </div>
  );

  return (
    <>
    <ScreenHead title={title} sub={steps > 1 ? `Step ${step + 1} of ${steps}` : sub} {...(step ? { onBack: () => { if (!pending) go(step - 1); } } : { back })} />
    <Screen>

      {kind === "nights" && step === 0 && (
        <>
          <p className="label">Stay longer at</p>
          <div className="flex flex-wrap gap-2">
            {stops.map((s) => (
              <button key={s.legId} type="button" className={`chip ${legId === s.legId ? "chip-on" : ""}`} onClick={() => setLegId(s.legId)}>
                {s.place}, {s.label.toLowerCase()}{s.nights ? `, ${s.nights} night${s.nights > 1 ? "s" : ""}` : ""}
              </button>
            ))}
          </div>
          <Count label="Extra nights" value={n} min={1} onChange={setN} />
        </>
      )}

      {kind === "stop" && step === 0 && (
        <>
          <p className="label">On which ride?</p>
          <div className="flex flex-wrap gap-2">
            {departures.map((s) => (
              <button key={s.legId} type="button" className={`chip ${legId === s.legId ? "chip-on" : ""}`} onClick={() => setLegId(s.legId)}>{s.label}: {s.place}</button>
            ))}
          </div>
          {/* The chosen ride, or all of the trip's stops while none is chosen. Another ride is another map. */}
          <PickArea {...(at?.area ?? { places: departures.flatMap((d) => d.area?.places ?? []) })}><PlacePicker key={legId} label="New stop" onTodo={(t) => onTodo("place", t)} value={place} onChange={setPlace} /></PickArea>
        </>
      )}
      {kind === "stop" && step === 1 && place && (
        <>
          <h2 className="h2">{short(place.name)}</h2>
          <Count label="Nights there" value={n} min={1} onChange={setN} />
          {accChips}
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] leading-snug">
            <input type="checkbox" className="size-5 shrink-0 accent-sea" checked={mustBe} onChange={(e) => setMustBe(e.target.checked)} />
            <span>I have to be there on exactly {n > 1 ? "these days" : "this day"}</span>
          </label>
          {!undated && <p className="muted">You carry on after {n} night{n > 1 ? "s" : ""}.</p>}
        </>
      )}

      {kind === "extend" && (
        <>
          {/* Jesse (Dec 22): one simple line for "ride home"; staying longer first is opt-in, and no nights are asked at home. */}
          <p className="label">Ride on from {endPlace} to</p>
          {home && (
            <button type="button" className={`chip ${isHome ? "chip-on" : ""}`} onClick={() => { setPlace(isHome ? null : home); setAfter(0); }}>
              Home: {short(home.name)}
            </button>
          )}
          <PickArea places={departures.at(-1)?.area?.places?.slice(-1)}><PlacePicker label={home ? "Or another place" : "Place"} onTodo={(t) => onTodo("place", t)} value={isHome ? null : place} onChange={(p) => { setPlace(p); setAfter(0); }} /></PickArea>
          {/* Jesse (Dec 22): the arrival night is a given; don't ask for it. Staying longer is opt-in. */}
          {place && <p className="font-medium">{isHome ? "Ride home" : "Ride on"} from {endPlace} to {short(place.name)}{undated ? "" : ` on ${fmtDay(addDays(tripEnd, 1 + extra))}`}</p>}
          {stayLonger
            ? <Count label={`Extra nights in ${endPlace}${place ? " first" : ""}`} value={extra} min={place ? 0 : 1} onChange={setExtra} />
            : <button type="button" className="lnk" onClick={() => { setStayLonger(true); if (!place) setExtra(1); }}>Stay longer in {endPlace}{place ? " first" : ""}</button>}
          {!place && stayLonger && <p className="muted">You stay {extra} more night{extra > 1 ? "s" : ""} in {endPlace}. The trip {undated ? `gets ${extra} day${extra > 1 ? "s" : ""} longer` : `ends ${fmtDay(addDays(tripEnd, extra))}`}.</p>}
          {place && (
            <>
              {!isHome && (
                <>
                  <Count label={`How many nights in ${short(place.name)}?`} value={after} min={0} onChange={setAfter} />
                  {after === 0 && <p className="muted">0 = the trip ends when you arrive.</p>}
                  {after > 0 && accChips}
                </>
              )}
            </>
          )}
        </>
      )}

      {kind === "earlier" && (
        <>
          <Count label="Leave this many days earlier" value={n} min={1} onChange={setN} />
          <p className="muted">The first ride moves earlier and you get {n} extra night{n > 1 ? "s" : ""} in {firstStop}. Later dates stay the same.</p>
        </>
      )}

      {missing && <p className="font-medium" role="status">{missing}</p>}
      {!last ? <button type="button" className="btn w-full" disabled={!ready} onClick={() => go(step + 1)}>Next</button> : grows ? (
        pending ? <p className="muted"><Busy>Saving…</Busy></p> : (
          <div className="space-y-2">
            {!undated && <h2 className="h2 pb-1">How should the trip grow?</h2>}
            {fixed && <p className="muted">{fixed.place} is fixed on {fixed.days}. {canEarlier ? "Starting earlier keeps it there." : "Ending later moves it."}</p>}
            <button type="button" className={fixed && canEarlier ? "btn-ghost w-full" : "btn w-full"} disabled={!ready} onClick={() => save("later")}>
              {undated ? `Make the trip ${daysBetween(tripStart, tripEnd) + 1 + n} days` : <>End later: {fmtRange(tripStart, addDays(tripEnd, n))}</>}
            </button>
            {canEarlier && (
              <button type="button" className={fixed ? "btn w-full" : "btn-ghost w-full"} disabled={!ready} onClick={() => save("earlier")}>
                Start earlier: {fmtRange(addDays(tripStart, -n), tripEnd)}
              </button>
            )}
            <p className="muted">
              {undated ? "The" : "End later: the"} days after the stop move back {n} day{n > 1 ? "s" : ""}.
              {canEarlier ? ` Start earlier: the days up to the stop move ${n} day${n > 1 ? "s" : ""} earlier, the end date stays.` : ""}
              {undated && kind === "stop" ? " New or changed days are planned by themselves." : ""}
            </p>
          </div>
        )
      ) : (
        <button type="button" className="btn w-full" disabled={!ready || pending} onClick={() => save()}>{pending ? <Busy>Saving…</Busy> : kind === "extend" && isHome ? "Add ride home" : "Add days"}</button>
      )}
      {note}
      {last && !(undated && kind === "stop") && <p className="muted">New or changed days are planned by themselves.</p>}
    </Screen>
    </>
  );
}
