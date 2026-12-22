"use client";

import { useWork } from "@/lib/useWork";
import { setTripBike } from "@/app/actions";
import { Busy } from "@/components/Spinner";
import { askConfirm } from "@/components/Confirm";
import type { Vehicle } from "@/lib/types";

/** The trip's one motorcycle, with its limits. Changing it re-plans every riding day. */
export default function TripBike({ tripId, bike, bikes, dayKm }: { tripId: number; bike: Vehicle | null; bikes: Vehicle[]; dayKm: number }) {
  const [pending, start] = useWork();
  return (
    <section className="card space-y-2">
      <h2 className="h2">Bike</h2>
      <select className="input" value={bike?.id ?? ""} disabled={pending}
        onChange={async (e) => {
          const b = bikes.find((x) => x.id === +e.target.value);
          if (b && (await askConfirm({ title: b.name, question: "Ride this bike for the whole trip?", note: "All days will be planned again." })))
            start(() => setTripBike(tripId, b.id));
        }}>
        <option value="" disabled>Choose…</option>
        {bikes.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
      {pending ? (
        <p className="muted text-sm"><Busy>Switching bike…</Busy></p>
      ) : bike && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="muted">Max per day</dt><dd>{dayKm} km</dd>
          <dt className="muted">Fuel range</dt><dd>refuel every ~{bike.refuel_km} km, max {bike.max_km} km</dd>
        </dl>
      )}
    </section>
  );
}
