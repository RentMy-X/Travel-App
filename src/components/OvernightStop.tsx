"use client";

import { Busy } from "./Spinner";

import { useEffect, useState } from "react";
import { useWork } from "@/lib/useWork";
import PlacePicker from "./PlacePicker";
import { addOvernightStop } from "@/app/actions";
import type { FuelStop, Place } from "@/lib/types";

/** Town part of a fuel stop name ("Shell · Coligny" or "Engen · near Laingsburg (12 km)"). */
function stopTown(s: FuelStop): Place | null {
  const last = s.name.split(" · ").pop() ?? "";
  const name = last.replace(/^near /, "").replace(/^\d+ km from /, "").replace(/\s*\(\d+ km\)$/, "").trim();
  return name && !/^(Fuel station|Refueling Point)/.test(name) ? { name, lat: s.lat, lon: s.lon } : null;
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
  const [pending, start] = useWork();

  // Towns at fuel stops within the daily limit, furthest first.
  const seen = new Set<string>();
  const towns = stops.filter((s) => s.km <= dayKm).reverse()
    .map((s) => ({ km: s.km, town: stopTown(s) }))
    .filter((t): t is { km: number; town: Place } => !!t.town && !seen.has(t.town.name) && !!seen.add(t.town.name))
    .slice(0, 4);
  // Every town on the route within the limit (Jesse, Dec 23: only fuel-stop towns were offered, so a 600 km bike
  // that refuels at ~300 km was only offered Delareyville, not Vryburg or Kuruman). Furthest first; fuel-stop towns until loaded.
  const [route, setRoute] = useState<{ name: string; lat: number; lon: number; km: number; fuel: boolean }[] | null>(null);
  const [lim, setLim] = useState<{ limit: number; borderLimit?: number } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/legs/${legId}/towns`, { signal: AbortSignal.timeout(110000) })
      .then(async (r) => { const j = await r.json(); if (live && r.ok) { setRoute(j.towns); setLim({ limit: j.limit, borderLimit: j.borderLimit }); } })
      .catch(() => {});
    return () => { live = false; };
  }, [legId]);
  const offer = route?.length
    ? [...route].reverse().slice(0, 6).map((t) => ({ km: t.km, fuel: t.fuel, town: { name: t.name, lat: t.lat, lon: t.lon } as Place }))
    : towns.map((t) => ({ ...t, fuel: true }));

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
      {!place && (
        <div className="space-y-1">
          <p className="label">Towns on your route within {lim ? `${lim.limit} km${lim.borderLimit ? ` (${lim.borderLimit} km once over the border)` : ""}` : `${dayKm} km`}, furthest first</p>
          {!route && <p className="muted text-sm"><Busy>Finding towns along the route…</Busy></p>}
          <div className="flex flex-wrap gap-2">
            {offer.map((t) => (
              <button key={t.town.name} type="button" className="chip" onClick={() => setPlace(t.town)}>{t.town.name} · {t.km} km{t.fuel ? " ⛽" : ""}</button>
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
            <button type="button" className="btn w-full" disabled={pending} onClick={() => save("keep")}>
              Keep the end date (one night less at {destination})
            </button>
          ) : (
            <p className="muted text-xs">Keeping the end date isn&apos;t possible: there&apos;s no spare night at {destination} to take off.</p>
          )}
          <button type="button" className="btn w-full" disabled={pending} onClick={() => save("start")}>Start the trip a day earlier</button>
          {earlierStays.map((st) => (
            <button key={st.id} type="button" className="btn w-full" disabled={pending} onClick={() => save("take", st.id)}>
              One night less at {st.name} (currently {st.nights} nights)
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-sm text-alert">{error}</p>}
    </div>
  );
}
