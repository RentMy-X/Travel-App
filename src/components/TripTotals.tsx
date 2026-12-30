import { daysBetween, fmtRange, fmtRangeDays, iso, isUndated, today } from "@/lib/dates";
import { distanceParts } from "@/lib/distance";
import { hoursText, paceKm } from "@/lib/limits";
import { days } from "@/lib/tripSteps";
import type { dayLimits, loadTrip } from "@/lib/trips";
import { DIRECTION_LABEL } from "@/lib/types";
import { units } from "@/lib/myUnits";

type Trip = Pick<NonNullable<Awaited<ReturnType<typeof loadTrip>>>, "trip" | "legs" | "stays">;

/** The lines under the trip's name, the same on Route and Trip Settings: the route, then the dates. */
export function TripSub({ route, start, end, choosing }: { route: string; start: string; end: string; choosing?: boolean }) {
  return <>{route && <span className="block">{route}</span>}<span className="block">{isUndated(start) ? fmtRangeDays(start, end, choosing) : fmtRange(start, end)}</span></>;
}

/** The trip in numbers, the same on Route and Trip Settings (Jesse, Dec 26): distances, kind of trip, days until it starts, and the pace. */
export default async function TripTotals({ t: { trip, legs, stays }, limitOf }: { t: Trip; limitOf: Awaited<ReturnType<typeof dayLimits>> }) {
  const u = await units();
  const start = iso(trip.start_date), end = iso(trip.end_date);
  const parts = distanceParts(legs.map((l) => ({ day: l.day, mode: l.mode, km: l.fuel?.route_km })), stays, start, end, u);
  const total = parts.length === 3 ? [
    [parts[0].split(" over ")[0], `over ${parts[0].split(" over ")[1]}`],
    [parts[1].replace("average ", "").replace(" per riding day", ""), "average riding day"],
    [parts[2].replace("longest day ", ""), "longest day"],
  ] : null;
  const until = isUndated(start) ? 0 : daysBetween(today(), start);
  const ride = legs.find((l) => l.mode === "motorcycle" || l.mode === "moto_support");
  const { km: full, maxHours } = limitOf({ vehicle_id: ride?.vehicle_id ?? null });
  return (
    <section aria-label="Trip summary" className="space-y-3">
      {total ? (
        <div className="flex gap-3">
          {total.map(([a, b]) => <div key={b} className="flex-1"><p className="text-[22px] leading-tight font-bold">{a}</p><p className="text-sm leading-tight text-muted">{b}</p></div>)}
        </div>
      ) : !trip.suggest_stops && <p className="text-muted">{parts[0]}. The distances appear here once every day has its route.</p>}
      <div className="text-[15px] leading-snug text-muted">
        <p>{DIRECTION_LABEL[trip.direction]}{until > 0 ? `. Leaving in ${days(until)}` : ""}.</p>
        {ride && <p>Pace: <b className="font-semibold text-ink">{trip.pace === "own" ? "My own maximum" : trip.pace === "leisurely" ? "Leisurely" : "Longer days"}</b>, up to {u.d(paceKm(full, trip.pace, trip.own_km))} or {hoursText(maxHours)} of riding a day</p>}
      </div>
    </section>
  );
}
