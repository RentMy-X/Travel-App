import { notFound } from "next/navigation";
import FuelLeg from "@/components/FuelLeg";
import { limitState } from "@/lib/limits";
import { loadTrip, maxDayKm, options, vehicles } from "@/lib/trips";
import { daysBetween, iso, tripDay } from "@/lib/dates";

// Route + fuel station lookups can take a while when the public servers are busy.
export const maxDuration = 120;

export default async function Fuel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const vs = await vehicles();
  const dayKm = await maxDayKm();
  const start = iso(t.trip.start_date);
  const accs = await options("accommodation");
  const spare = (day: string, place: string) => {
    const s = t.stays.find((x) => x.check_in === day && x.place.name === place);
    return s ? daysBetween(s.check_in, s.check_out) : 0;
  };
  const legs = t.legs.filter((l) => l.mode !== "air");
  const over = legs.filter((l) => ["over", "far"].includes(limitState(l, dayKm)));
  const unplanned = legs.filter((l) => !l.fuel).length;
  return (
    <>
      {over.length > 0 && (
        <div className="rounded-xl border-2 border-alert bg-white p-3 text-alert">
          <p className="font-bold">
            {over.length === 1 ? "1 day is" : `${over.length} days are`} over your daily limit of {dayKm} km:
          </p>
          <ul className="mt-1 space-y-1 text-sm">
            {over.map((l) => (
              <li key={l.id}>
                <a href={`#leg-${l.id}`} className="underline">{tripDay(start, l.day)}</a>: {l.fuel!.route_km} km
                <span className="opacity-80"> ({l.fuel!.route_km - dayKm} km over)</span>
              </li>
            ))}
          </ul>
          <a href={`#leg-${over[0].id}`} className="btn-ghost btn-small mt-2 inline-block">Take me there</a>
        </div>
      )}
      {unplanned > 0 && (
        <p className="text-sm text-sun">{unplanned === 1 ? "1 day has" : `${unplanned} days have`} no fuel plan yet, so {unplanned === 1 ? "its" : "their"} distance isn&apos;t checked against your limit.</p>
      )}
      <p className="muted">
        Fuel stops follow the main road route between your places (OpenStreetMap). If your GPS route is different, add via points so the
        two match. Stations come from OpenStreetMap and may be incomplete in remote areas, so check before relying on one.
      </p>
      {legs.map((l) => (
        <FuelLeg startDate={start} key={`${l.id}-${l.day}-${l.to_place.name}`} dayKm={dayKm} accommodations={accs} spareNights={spare(l.day, l.to_place.name)} leg={{ ...l, fuel_at: l.fuel_at ? new Date(l.fuel_at).toISOString() : null }}
          vehicles={vs.filter((v) => v.active && v.kind === (l.mode === "car" ? "car" : "motorcycle"))} />
      ))}
    </>
  );
}
