"use client";

import { Busy } from "./Spinner";

import { useState } from "react";
import { sameTown } from "@/lib/visits";
import { useChange } from "./Refused";
import PlacePicker from "./PlacePicker";
import { restDayTravel } from "@/app/actions";
import type { LaterEnd } from "./ChangeEnd";
import type { Place } from "@/lib/types";

/** "Travel to a next stop today" on a rest day: pick any later stop of the trip or a new town. */
export default function RestDay({ legId, day, dayLabel, stops }: { legId: number; day: string; dayLabel: string; stops: LaterEnd[] }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const { pending, run, note } = useChange();
  const short = (n: string) => n.split(",")[0];
  const hit = place ? stops.find((s) => sameTown(s.place, place)) : undefined;
  const nights = (n: number) => `${n} night${n > 1 ? "s" : ""}`;

  const save = (how: "extra" | "earlier" | null) => run((anyway) => restDayTravel(legId, day, place!, how, anyway));

  if (!open) return <button type="button" className="lnk" onClick={() => setOpen(true)}>Ride on this day instead</button>;
  return (
    <div className="mt-2 space-y-4">
      {!place && stops.length > 0 && (
        <div className="space-y-1">
          <p className="label">Ride on to one of the trip&apos;s stops</p>
          <div className="flex flex-wrap gap-2">
            {stops.map((s) => (
              <button key={s.place.name} type="button" className="chip" onClick={() => setPlace(s.place)}>{short(s.place.name)}, {s.label.toLowerCase()}</button>
            ))}
          </div>
        </div>
      )}
      <PlacePicker label={`Where do you stop on ${dayLabel}?`} value={place} onChange={setPlace} />
      {place && !hit && (
        <div className="space-y-1">
          <p className="muted">You&apos;ll ride to {short(place.name)} that day and sleep there. The next day starts from there, and later dates stay the same.</p>
          <button type="button" className="btn w-full" disabled={pending} onClick={() => save(null)}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
        </div>
      )}
      {place && hit && (
        <div className="space-y-2">
          <p className="font-medium">You&apos;ll reach {short(place.name)} {nights(hit.freed)} early. What should happen?</p>
          {hit.hasStay ? (
            <button type="button" className="btn w-full" disabled={pending} onClick={() => save("extra")}>{pending ? <Busy>Saving…</Busy> : `Stay ${nights(hit.freed)} longer in ${short(place.name)}`}</button>
          ) : (
            <p className="muted">There&apos;s no stay booked in {short(place.name)}, so the extra nights can&apos;t go there.</p>
          )}
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("earlier")}>
            {hit.fixed ? `Move ${hit.fixed.place} to ${hit.fixed.earlier}` : `Move later days ${hit.freed > 1 ? `${hit.freed} days` : "a day"} earlier`}
          </button>
          {stops[0]?.place.name !== place.name && <p className="muted">The stops in between are dropped.</p>}
        </div>
      )}
      <button type="button" className="lnk" onClick={() => { setOpen(false); setPlace(null); }}>Keep the rest day</button>
      {note}
    </div>
  );
}
