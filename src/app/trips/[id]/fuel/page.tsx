import { notFound } from "next/navigation";
import FuelLeg from "@/components/FuelLeg";
import { loadTrip, maxDayKm, options, vehicles } from "@/lib/trips";
import { daysBetween } from "@/lib/dates";

// Route + fuel station lookups can take a while when the public servers are busy.
export const maxDuration = 120;

export default async function Fuel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const vs = await vehicles();
  const dayKm = await maxDayKm();
  const accs = await options("accommodation");
  const spare = (day: string, place: string) => {
    const s = t.stays.find((x) => x.check_in === day && x.place.name === place);
    return s ? daysBetween(s.check_in, s.check_out) : 0;
  };
  const legs = t.legs.filter((l) => l.mode !== "air");
  return (
    <>
      <p className="muted">
        Fuel stops follow the main road route between your places (OpenStreetMap). If your GPS route is different, add via points so the
        two match. Stations come from OpenStreetMap and may be incomplete in remote areas, so check before relying on one.
      </p>
      {legs.map((l) => (
        <FuelLeg key={`${l.id}-${l.day}-${l.to_place.name}`} dayKm={dayKm} accommodations={accs} spareNights={spare(l.day, l.to_place.name)} leg={{ ...l, fuel_at: l.fuel_at ? new Date(l.fuel_at).toISOString() : null }}
          vehicles={vs.filter((v) => v.active && v.kind === (l.mode === "car" ? "car" : "motorcycle"))} />
      ))}
    </>
  );
}
