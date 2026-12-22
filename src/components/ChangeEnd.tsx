"use client";

import { Busy } from "./Spinner";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import PlacePicker from "./PlacePicker";
import { changeDayEnd } from "@/app/actions";
import type { Place } from "@/lib/types";

/** A place where a later day ends: picking it skips the days in between. */
export type LaterEnd = { place: Place; label: string; freed: number; hasStay: boolean };

export default function ChangeEnd({ legId, later, onDone }: { legId: number; later: LaterEnd[]; onDone: () => void }) {
  const [place, setPlace] = useState<Place | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useWork();
  const short = (n: string) => n.split(",")[0];
  const hit = place ? later.find((l) => l.place.name === place.name) : undefined;
  const nights = (n: number) => `${n} night${n > 1 ? "s" : ""}`;

  const save = (how: "extra" | "earlier" | null) =>
    start(async () => {
      setError(null);
      try {
        const r = await changeDayEnd(legId, place!, how);
        if (r.error) setError(r.error);
        else onDone();
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });

  return (
    <div className="space-y-3 rounded-xl bg-sand p-3">
      {later.length > 0 && !place && (
        <div className="space-y-1">
          <p className="label">Ride on to a later stop</p>
          <div className="flex flex-wrap gap-2">
            {later.map((l) => (
              <button key={l.place.name} type="button" className="chip" onClick={() => setPlace(l.place)}>{short(l.place.name)} · {l.label}</button>
            ))}
          </div>
        </div>
      )}
      <PlacePicker label="End this day at" value={place} onChange={setPlace} />
      {place && !hit && (
        <div className="space-y-1">
          <p className="muted text-xs">You&apos;ll sleep in {short(place.name)} instead, and the next day starts from there.</p>
          <button type="button" className="btn w-full" disabled={pending} onClick={() => save(null)}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
        </div>
      )}
      {place && hit && hit.freed === 0 && (
        <button type="button" className="btn w-full" disabled={pending} onClick={() => save(null)}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
      )}
      {place && hit && hit.freed > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">You&apos;ll reach {short(place.name)} {nights(hit.freed)} early. What should happen?</p>
          {hit.hasStay ? (
            <button type="button" className="btn w-full" disabled={pending} onClick={() => save("extra")}>
              {pending ? <Busy>Saving…</Busy> : `Stay ${nights(hit.freed)} longer in ${short(place.name)}`}
            </button>
          ) : (
            <p className="muted text-xs">There&apos;s no stay booked in {short(place.name)}, so the extra nights can&apos;t go there.</p>
          )}
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("earlier")}>
            Move later days {hit.freed > 1 ? `${hit.freed} days` : "a day"} earlier
          </button>
          <p className="muted text-xs">The stops in between are dropped. Tap Plan this day again afterwards.</p>
        </div>
      )}
      {error && <p className="text-sm text-alert">{error}</p>}
    </div>
  );
}
