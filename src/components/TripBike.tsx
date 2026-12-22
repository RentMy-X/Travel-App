"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { setTripBike } from "@/app/actions";
import { Busy } from "@/components/Spinner";
import type { Vehicle } from "@/lib/types";
import Replan from "@/components/Replan";

// "Plan the stops again": hidden for now (Jesse, Dec 22: "leave it for future"). The code stays; set to true to bring it back.
const SHOW_REPLAN = false;

/**
 * The trip's one motorcycle, with its limits. Picking another bike shows "Change bike" and Cancel;
 * changing it re-plans every riding day. Ids are compared as strings: bigint ids arrive from the database as text.
 */
export default function TripBike({ tripId, bike, bikes, dayKm }: { tripId: number; bike: Vehicle | null; bikes: Vehicle[]; dayKm: number }) {
  const [pending, start] = useWork();
  const current = bike ? String(bike.id) : "";
  const [choice, setChoice] = useState(current);
  const [saved, setSaved] = useState<string | null>(null);
  const [replan, setReplan] = useState(false);
  const picked = bikes.find((x) => String(x.id) === choice);
  const changing = choice !== current && !!picked;

  return (
    <section className="card space-y-2">
      <h2 className="h2">Bike</h2>
      <select className="input" value={choice} disabled={pending}
        onChange={(e) => { setChoice(e.target.value); setSaved(null); }}>
        <option value="" disabled>Choose…</option>
        {bikes.map((v) => <option key={v.id} value={String(v.id)}>{v.name}</option>)}
      </select>
      {pending ? (
        <p className="muted text-sm"><Busy>Changing to the {picked?.name}…</Busy></p>
      ) : changing ? (
        <div className="space-y-2 rounded-xl bg-sand p-3">
          <p className="text-sm">Ride the <b>{picked!.name}</b> for the whole trip? All days will be planned again with its limits.</p>
          <div className="flex gap-2">
            <button type="button" className="btn flex-1"
              onClick={() => start(async () => { await setTripBike(tripId, picked!.id); setSaved(picked!.name); setReplan(SHOW_REPLAN); })}>
              Change bike
            </button>
            <button type="button" className="btn-ghost" onClick={() => setChoice(current)}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          {saved && <p className="text-sm font-medium text-sea">✓ Saved. This trip now uses the {saved}. Its days are being planned again.</p>}
          {bike && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="muted">Max per day</dt><dd>{dayKm} km</dd>
              <dt className="muted">Fuel range</dt><dd>refuel every ~{bike.refuel_km} km, max {bike.max_km} km</dd>
            </dl>
          )}
          {SHOW_REPLAN && bike && (replan
            ? <Replan key={bike.id} tripId={tripId} bikeName={bike.name} onClose={() => setReplan(false)} />
            : <button type="button" className="btn-ghost btn-small" onClick={() => setReplan(true)}>Plan the stops again</button>)}
        </>
      )}
    </section>
  );
}
