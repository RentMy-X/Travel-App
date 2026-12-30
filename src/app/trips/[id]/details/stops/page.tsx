import { notFound } from "next/navigation";
import { ScreenHead, Screen } from "@/components/Screen";
import StopSwitches from "@/components/StopSwitches";
import { iso, today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { tripTitles } from "@/lib/title";
import { loadTrip } from "@/lib/trips";
import { daysSig } from "@/lib/undoTowns";

/** Stops and nights, from Trip Settings: ride through, visit or sleep there. */
export default async function Stops({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, t = await loadTrip(+id);
  if (!t) notFound();
  const { trip, legs, stays } = t, sig = await daysSig(sql, trip.id);
  return (
    <>
      <ScreenHead back={`/trips/${id}/details`} title="Stops and nights" sub={tripTitles(trip.name, trip.direction, legs).title} />
      <Screen>
        <StopSwitches key={sig} tripId={trip.id} sig={sig} today={today()} start={iso(trip.start_date)} end={iso(trip.end_date)} home={trip.direction !== "oneway"} choosing={!!trip.suggest_stops}
          legs={legs.map((l) => ({ id: l.id, day: l.day, mode: l.mode, from_place: l.from_place, to_place: l.to_place, via: l.via, km: l.fuel?.route_km ?? null }))}
          stays={stays.map((s) => ({ id: s.id, place: s.place, check_in: s.check_in, check_out: s.check_out }))} />
      </Screen>
    </>
  );
}
