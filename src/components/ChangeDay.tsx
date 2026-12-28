"use client";

import { nudge } from "./Nudge";
import { useRouter } from "@/lib/useGo";
import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { setLegVehicle } from "@/app/actions";
import { planLeg, useLegBusy } from "@/lib/planClient";
import type { Fixed } from "@/lib/fixedDays";
import type { LaterStay } from "@/lib/tripSteps";
import type { Place, Vehicle } from "@/lib/types";
import ChangeEnd, { type LaterEnd, type NowEnd } from "./ChangeEnd";
import MakeRest from "./MakeRest";
import { RowBody } from "./Screen";
import { Busy } from "./Spinner";

/** The parts of "Change this day" that need the browser: looking for fuel again, and picking a car. */
export function LookAgain({ legId, back, ready }: { legId: number; back: string; ready: boolean }) {
  const router = useRouter();
  const planning = useLegBusy(legId);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button type="button" className="row disabled:opacity-60" disabled={planning || !ready}
        onClick={async () => { setError(null); const r = await planLeg(legId); if (r.error) setError(`${r.error} Try again in a minute.`); else router.push(back); router.refresh(); nudge(); }}>
        <RowBody icon="fuel" title={planning ? <Busy>Planning this day again…</Busy> : "Look for fuel stops again"} sub="If a Refueling Point has closed or changed" />
      </button>
      {error && <p className="pb-3 font-semibold text-alert">{error}</p>}
    </>
  );
}

export function PickCar({ legId, value, vehicles }: { legId: number; value: number | null; vehicles: Vehicle[] }) {
  const [pending, start] = useWork();
  return (
    <label className="block pb-3">
      <span className="label">Vehicle {pending && <Busy>Saving…</Busy>}</span>
      <select className="input" value={value ?? ""} onChange={(e) => start(() => setLegVehicle(legId, +e.target.value))}>
        <option value="" disabled>Choose…</option>
        {vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
    </label>
  );
}

export function EndElsewhere({ trip, ...p }: { trip: string; legId: number; later: LaterEnd[]; reach: number; homeOver?: string; now: NowEnd; finalEnd?: string; pick?: Place }) {
  const router = useRouter();
  return <ChangeEnd {...p} onDone={() => router.push(trip)} />;
}

export function RestInstead({ trip, ...p }: { trip: string; legId: number; here: string; destination: string; laterStays: LaterStay[]; undated: boolean; firstDay: boolean; fixed: Fixed | null; canStart: boolean }) {
  const router = useRouter();
  return <MakeRest {...p} onClose={() => router.push(trip)} />;
}
