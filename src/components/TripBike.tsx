"use client";

import { useState } from "react";
import ChangeTrip from "@/components/ChangeTrip";
import type { Vehicle } from "@/lib/types";
import Replan from "@/components/Replan";
import { useUnits } from "./UnitsProvider";

// "Plan the stops again": hidden for now (Jesse, Dec 22: "leave it for future"). The code stays; set to true to bring it back.
const SHOW_REPLAN = false;

/**
 * The trip's one motorcycle, with its limits. Picking another bike shows "Change bike" and Cancel;
 * changing it re-plans every riding day, and chooses new towns when the app's own are too far apart for it (`shorter`: those bikes, with their km a day). Ids are compared as strings: bigint ids arrive from the database as text.
 */
export default function TripBike({ tripId, bike, bikes, dayKm, shorter }: { tripId: number; bike: Vehicle | null; bikes: Vehicle[]; dayKm: number; shorter: Record<string, number> }) {
  const u = useUnits();
  const current = bike ? String(bike.id) : "";
  const [choice, setChoice] = useState(current);
  const [saved, setSaved] = useState<{ name: string; few: boolean } | null>(null);
  const [replan, setReplan] = useState(false);
  const picked = bikes.find((x) => String(x.id) === choice);
  const changing = choice !== current && !!picked;

  return (
    <section className="space-y-3">
      <select className="input" value={choice} aria-label="Motorcycle"
        onChange={(e) => { setChoice(e.target.value); setSaved(null); }}>
        <option value="" disabled>Choose…</option>
        {bikes.map((v) => <option key={v.id} value={String(v.id)}>{v.name}</option>)}
      </select>
      {changing ? (
        <ChangeTrip key={choice} tripId={tripId} change={{ bike: picked!.id }} undo={bike ? `Keep the ${bike.name}` : "Cancel"} onUndo={() => setChoice(current)}
          busyText={shorter[choice] ? `Planning your route again for the ${picked!.name}. This can take a couple of minutes…` : `Changing to the ${picked!.name}…`}
          onDone={(few) => { setSaved({ name: picked!.name, few }); setReplan(SHOW_REPLAN); }}>
          {(save) => (
            <div className="space-y-3">
              <p>Ride the <b>{picked!.name}</b> for the whole trip? {shorter[choice]
                ? `It rides up to ${u.d(shorter[choice])} a day, so the app will choose new overnight towns that are closer together. Your destination, rest days and towns you chose yourself stay.`
                : "All days will be planned again with its limits."}</p>
              <div className="grid gap-2">
                <button type="button" className="btn w-full" onClick={save}>Change bike</button>
                <button type="button" className="btn-ghost" onClick={() => setChoice(current)}>Cancel</button>
              </div>
            </div>
          )}
        </ChangeTrip>
      ) : (
        <>
          {saved && <p className="font-semibold">Saved. This trip now uses the {saved.name}. {saved.few ? "There were too few towns on the way for shorter days, so your towns stayed. Days that are too long are marked." : "Its days are planned again with the new limits."}</p>}
          {bike && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="muted">Max per day</dt><dd>{u.d(dayKm)}</dd>
              <dt className="muted">Fuel range</dt><dd>refuel every ~{u.d(bike.refuel_km)}, max {u.d(bike.max_km)}</dd>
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
