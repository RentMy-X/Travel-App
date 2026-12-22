"use client";

import { Busy } from "./Spinner";

import { useState, useTransition } from "react";
import PlacePicker from "./PlacePicker";
import { addOvernightStop } from "@/app/actions";
import type { FuelStop, Place } from "@/lib/types";

/** Town part of a fuel stop name ("Shell · Coligny" or "Engen · near Laingsburg (12 km)"). */
function stopTown(s: FuelStop): Place | null {
  const last = s.name.split(" · ").pop() ?? "";
  const name = last.replace(/^near /, "").replace(/\s*\(\d+ km\)$/, "").trim();
  return name && !name.startsWith("Fuel station") ? { name, lat: s.lat, lon: s.lon } : null;
}

export default function OvernightStop({
  legId, stops, dayKm, destination, spareNights, accommodations, earlierStays,
}: {
  legId: number; stops: FuelStop[]; dayKm: number; destination: string; spareNights: number; accommodations: string[];
  earlierStays: { id: number; name: string; nights: number }[];
}) {
  const [place, setPlace] = useState<Place | null>(null);
  const [acc, setAcc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Towns at fuel stops within the daily limit, furthest first.
  const seen = new Set<string>();
  const towns = stops.filter((s) => s.km <= dayKm).reverse()
    .map((s) => ({ km: s.km, town: stopTown(s) }))
    .filter((t): t is { km: number; town: Place } => !!t.town && !seen.has(t.town.name) && !!seen.add(t.town.name))
    .slice(0, 4);

  const save = (how: "push" | "keep" | "start" | "take", takeId: number | null = null) =>
    start(async () => {
      setError(null);
      try {
        const r = await addOvernightStop(legId, place!, how, acc, 1, true, takeId);
        if (r.error) setError(r.error);
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });

  return (
    <div className="space-y-3 rounded-xl bg-sand p-3 text-ink">
      {towns.length > 0 && !place && (
        <div className="space-y-1">
          <p className="label">Towns with fuel within your limit</p>
          <div className="flex flex-wrap gap-2">
            {towns.map((t) => (
              <button key={t.town.name} type="button" className="chip" onClick={() => setPlace(t.town)}>{t.town.name} · {t.km} km</button>
            ))}
          </div>
        </div>
      )}
      <PlacePicker label="Sleep over at" value={place} onChange={setPlace} />
      {accommodations.length > 0 && (
        <div className="space-y-1">
          <p className="label">Accommodation (optional)</p>
          <div className="flex flex-wrap gap-2">
            {accommodations.map((a) => (
              <button key={a} type="button" className={`chip ${acc === a ? "chip-on" : ""}`}
                onClick={() => setAcc(acc === a ? null : a)}>{a}</button>
            ))}
          </div>
        </div>
      )}
      {place && (
        <div className="space-y-2">
          <p className="text-sm font-medium">What happens to the rest of the trip?</p>
          <button type="button" className="btn w-full" disabled={pending} onClick={() => save("push")}>
            {pending ? <Busy>Saving…</Busy> : "Push later days back a day"}
          </button>
          {spareNights >= 2 ? (
            <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("keep")}>
              Keep the end date (one night less at {destination})
            </button>
          ) : (
            <p className="muted text-xs">Keeping the end date isn&apos;t possible: there&apos;s no spare night at {destination} to take off.</p>
          )}
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("start")}>Start the trip a day earlier</button>
          {earlierStays.map((st) => (
            <button key={st.id} type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("take", st.id)}>
              One night less at {st.name} (now {st.nights} nights)
            </button>
          ))}
          <p className="muted text-xs">Both new days need their fuel stops found again afterwards.</p>
        </div>
      )}
      {error && <p className="text-sm text-alert">{error}</p>}
    </div>
  );
}
