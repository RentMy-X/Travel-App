"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import PlacePicker from "./PlacePicker";
import { Busy } from "./Spinner";
import { addTripDays, type AddDays as AddDaysInput } from "@/app/actions";
import type { Place } from "@/lib/types";
import { addDays, fmtDay, fmtRange } from "@/lib/dates";

export type DayStop = { legId: number; label: string; place: string; nights: number };

const KINDS = [
  ["nights", "Extra nights at a stop"],
  ["stop", "A new stop on the way"],
  ["extend", "More at the end"],
  ["earlier", "Leave earlier"],
] as const;

function Count({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm">{label}</span>
      <span className="flex items-center gap-2">
        <button type="button" className="btn-ghost btn-small w-10" onClick={() => onChange(Math.max(min, value - 1))}>−</button>
        <b className="w-6 text-center">{value}</b>
        <button type="button" className="btn-ghost btn-small w-10" onClick={() => onChange(value + 1)}>＋</button>
      </span>
    </div>
  );
}

/** "Add days" on the Overview: four ways to make a trip longer. Later days move back where needed. */
export default function AddDays({ tripId, start: tripStart, end: tripEnd, today, stops, departures, endPlace, home, firstStop, accommodations }: {
  tripId: number;
  start: string; end: string; today: string;
  stops: DayStop[]; // every arrival, for extra nights
  departures: DayStop[]; // every ride, to add a stop on it
  endPlace: string;
  home?: Place | null; // where the trip started, offered as "Home" when the trip ends somewhere else
  firstStop: string;
  accommodations: string[];
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("nights");
  const [legId, setLegId] = useState<number | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [n, setN] = useState(1);
  const [after, setAfter] = useState(0);
  const [extra, setExtra] = useState(0); // extra nights at the end place before riding on (the arrival night is always slept)
  const [stayLonger, setStayLonger] = useState(false);
  const [acc, setAcc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useWork();

  const reset = (k: typeof kind) => { setKind(k); setLegId(null); setPlace(null); setN(1); setAfter(0); setExtra(0); setStayLonger(false); setAcc(null); setError(null); };
  const isHome = !!home && !!place && place.name === home.name;
  const short = (n: string) => n.split(",")[0];
  const ready = kind === "nights" ? !!legId : kind === "stop" ? !!legId && !!place : kind === "extend" ? !!place || (stayLonger && extra >= 1) : true;
  // Extra nights or a new stop: the trip either ends later or starts earlier (not once it has started or into the past).
  const grows = kind === "nights" || kind === "stop";
  const canEarlier = tripStart > today && addDays(tripStart, -n) >= today;
  const save = (grow: "later" | "earlier" = "later") =>
    start(async () => {
      setError(null);
      const input: AddDaysInput =
        kind === "nights" ? { kind, legId: legId!, nights: n, grow }
        : kind === "stop" ? { kind, legId: legId!, place: place!, nights: n, accommodation: acc, grow }
        : kind === "extend" ? { kind, place, nightsBefore: place ? 1 + extra : extra, nightsAfter: place ? after : 0, accommodation: acc }
        : { kind, nights: n };
      try {
        const r = await addTripDays(tripId, input);
        if (r.error) setError(r.error);
        else { setOpen(false); reset("nights"); }
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });

  if (!open) return <button type="button" className="btn-ghost w-full" onClick={() => setOpen(true)}>＋ Add days to this trip</button>;

  const accChips = accommodations.length > 0 && (
    <div className="flex flex-wrap gap-2">
      {accommodations.map((a) => (
        <button key={a} type="button" className={`chip ${acc === a ? "chip-on" : ""}`} onClick={() => setAcc(acc === a ? null : a)}>{a}</button>
      ))}
    </div>
  );

  return (
    <div className="space-y-3 rounded-xl bg-sand p-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" className={`chip ${kind === k ? "chip-on" : ""}`} onClick={() => reset(k)}>{label}</button>
        ))}
      </div>

      {kind === "nights" && (
        <>
          <p className="label">Stay longer at</p>
          <div className="flex flex-wrap gap-2">
            {stops.map((s) => (
              <button key={s.legId} type="button" className={`chip ${legId === s.legId ? "chip-on" : ""}`} onClick={() => setLegId(s.legId)}>
                {s.place} · {s.label}{s.nights ? ` · ${s.nights} night${s.nights > 1 ? "s" : ""}` : ""}
              </button>
            ))}
          </div>
          <Count label="Extra nights" value={n} min={1} onChange={setN} />
        </>
      )}

      {kind === "stop" && (
        <>
          <p className="label">On which ride?</p>
          <div className="flex flex-wrap gap-2">
            {departures.map((s) => (
              <button key={s.legId} type="button" className={`chip ${legId === s.legId ? "chip-on" : ""}`} onClick={() => setLegId(s.legId)}>{s.label}: {s.place}</button>
            ))}
          </div>
          <PlacePicker label="New stop" value={place} onChange={setPlace} />
          <Count label="Nights there" value={n} min={1} onChange={setN} />
          {accChips}
          <p className="muted text-xs">You ride to the new stop and carry on after {n} night{n > 1 ? "s" : ""}.</p>
        </>
      )}

      {kind === "extend" && (
        <>
          {/* Jesse (Dec 22): one simple line for "ride home"; staying longer first is opt-in, and no nights are asked at home. */}
          <p className="label">Ride on from {endPlace} to</p>
          {home && (
            <button type="button" className={`chip ${isHome ? "chip-on" : ""}`} onClick={() => { setPlace(isHome ? null : home); setAfter(0); }}>
              🏠 Home: {short(home.name)}
            </button>
          )}
          <PlacePicker label={home ? "Or another place" : "Place"} value={isHome ? null : place} onChange={(p) => { setPlace(p); setAfter(0); }} />
          {/* Jesse (Dec 22): the arrival night is a given; don't ask for it. Staying longer is opt-in. */}
          {place && <p className="font-medium">{isHome ? "Ride home" : "Ride on"} from {endPlace} to {short(place.name)} on {fmtDay(addDays(tripEnd, 1 + extra))}</p>}
          {stayLonger
            ? <Count label={`Extra nights in ${endPlace}${place ? " first" : ""}`} value={extra} min={place ? 0 : 1} onChange={setExtra} />
            : <button type="button" className="text-sm text-sea underline" onClick={() => { setStayLonger(true); if (!place) setExtra(1); }}>Stay longer in {endPlace}{place ? " first" : ""}</button>}
          {!place && stayLonger && <p className="muted text-xs">You stay {extra} more night{extra > 1 ? "s" : ""} in {endPlace}. The trip ends {fmtDay(addDays(tripEnd, extra))}.</p>}
          {place && (
            <>
              {!isHome && (
                <>
                  <Count label={`How many nights in ${short(place.name)}?`} value={after} min={0} onChange={setAfter} />
                  {after === 0 && <p className="muted text-xs">0 = the trip ends when you arrive.</p>}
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
          <p className="muted text-xs">The first ride moves earlier and you get {n} extra night{n > 1 ? "s" : ""} in {firstStop}. Later dates stay the same.</p>
        </>
      )}

      {grows ? (
        pending ? <p className="muted"><Busy>Saving…</Busy></p> : (
          <div className="space-y-2">
            <p className="label">How should the trip grow?</p>
            <button type="button" className="btn w-full" disabled={!ready} onClick={() => save("later")}>
              End later: {fmtRange(tripStart, addDays(tripEnd, n))}
            </button>
            {canEarlier && (
              <button type="button" className="btn w-full" disabled={!ready} onClick={() => save("earlier")}>
                Start earlier: {fmtRange(addDays(tripStart, -n), tripEnd)}
              </button>
            )}
            <p className="muted text-xs">
              End later: the days after the stop move back {n} day{n > 1 ? "s" : ""}.
              {canEarlier ? ` Start earlier: the days up to the stop move ${n} day${n > 1 ? "s" : ""} earlier, the end date stays.` : ""}
            </p>
            <button type="button" className="btn-ghost w-full" onClick={() => { setOpen(false); reset("nights"); }}>Cancel</button>
          </div>
        )
      ) : (
        <div className="flex gap-2">
          <button type="button" className="btn flex-1" disabled={!ready || pending} onClick={() => save()}>{pending ? <Busy>Saving…</Busy> : kind === "extend" && isHome ? "Add ride home" : "Add days"}</button>
          <button type="button" className="btn-ghost" onClick={() => { setOpen(false); reset("nights"); }}>Cancel</button>
        </div>
      )}
      {error && <p className="text-alert">{error}</p>}
      <p className="muted text-xs">New or changed days are planned on the Route planning tab by themselves.</p>
    </div>
  );
}
