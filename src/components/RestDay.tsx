"use client";

import { Busy } from "./Spinner";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import PlacePicker from "./PlacePicker";
import { restDayTravel } from "@/app/actions";
import type { LaterEnd } from "./ChangeEnd";
import type { Place } from "@/lib/types";

/** "Travel to a next stop today" on a rest day: pick any later stop of the trip or a new town. */
export default function RestDay({ legId, day, dayLabel, stops }: { legId: number; day: string; dayLabel: string; stops: LaterEnd[] }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useWork();
  const short = (n: string) => n.split(",")[0];
  const hit = place ? stops.find((s) => s.place.name === place.name) : undefined;
  const nights = (n: number) => `${n} night${n > 1 ? "s" : ""}`;

  const save = (how: "extra" | "earlier" | null) =>
    start(async () => {
      setError(null);
      try {
        const r = await restDayTravel(legId, day, place!, how);
        if (r.error) setError(r.error);
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });

  if (!open) return <button type="button" className="text-sm text-sea underline" onClick={() => setOpen(true)}>No, I want to travel to a next stop today</button>;
  return (
    <div className="mt-2 space-y-3 rounded-xl bg-sand p-3 text-sm">
      {!place && stops.length > 0 && (
        <div className="space-y-1">
          <p className="label">Travel on to one of the trip&apos;s stops</p>
          <div className="flex flex-wrap gap-2">
            {stops.map((s) => (
              <button key={s.place.name} type="button" className="chip" onClick={() => setPlace(s.place)}>{short(s.place.name)} · {s.label}</button>
            ))}
          </div>
        </div>
      )}
      <PlacePicker label={`Where do you stop on ${dayLabel}?`} value={place} onChange={setPlace} />
      {place && !hit && (
        <div className="space-y-1">
          <p className="muted text-xs">You&apos;ll travel to {short(place.name)} today and sleep there. The next day starts from there, and later dates stay the same.</p>
          <button type="button" className="btn w-full" disabled={pending} onClick={() => save(null)}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
        </div>
      )}
      {place && hit && (
        <div className="space-y-2">
          <p className="font-medium">You&apos;ll reach {short(place.name)} {nights(hit.freed)} early. What should happen?</p>
          {hit.hasStay ? (
            <button type="button" className="btn w-full" disabled={pending} onClick={() => save("extra")}>{pending ? <Busy>Saving…</Busy> : `Stay ${nights(hit.freed)} longer in ${short(place.name)}`}</button>
          ) : (
            <p className="muted text-xs">There&apos;s no stay booked in {short(place.name)}, so the extra nights can&apos;t go there.</p>
          )}
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("earlier")}>
            Move later days {hit.freed > 1 ? `${hit.freed} days` : "a day"} earlier
          </button>
          {stops[0]?.place.name !== place.name && <p className="muted text-xs">The stops in between are dropped.</p>}
        </div>
      )}
      <button type="button" className="muted w-full text-xs underline" onClick={() => { setOpen(false); setPlace(null); }}>Keep the rest day</button>
      {error && <p className="text-alert">{error}</p>}
    </div>
  );
}
