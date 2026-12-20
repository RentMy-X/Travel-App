import { notFound } from "next/navigation";
import FuelLeg from "@/components/FuelLeg";
import { loadTrip, maxDayKm, vehicles } from "@/lib/trips";

// Route + fuel station lookups can take a while when the public servers are busy.
export const maxDuration = 120;

export default async function Fuel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const vs = await vehicles();
  const dayKm = await maxDayKm();
  const legs = t.legs.filter((l) => l.mode !== "air");
  return (
    <>
      <p className="muted">
        Fuel stops follow the main road route between your places (OpenStreetMap). If your GPS route is different, add via points so the
        two match. Stations come from OpenStreetMap and may be incomplete in remote areas, so check before relying on one.
      </p>
      {legs.map((l) => (
        <FuelLeg key={l.id} dayKm={dayKm} leg={{ ...l, fuel_at: l.fuel_at ? new Date(l.fuel_at).toISOString() : null }}
          vehicles={vs.filter((v) => v.active && v.kind === (l.mode === "car" ? "car" : "motorcycle"))} />
      ))}
    </>
  );
}
