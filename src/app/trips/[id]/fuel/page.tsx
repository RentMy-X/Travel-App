import { notFound } from "next/navigation";
import FuelLeg from "@/components/FuelLeg";
import { limitState } from "@/lib/limits";
import type { Balance } from "@/components/BalanceDays";
import type { LaterEnd } from "@/components/ChangeEnd";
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
  const laterEnds = (i: number): LaterEnd[] => {
    const a = legs[i];
    return legs.slice(i + 1).map((l) => ({
      place: l.to_place, label: tripDay(start, l.day).split(" · ")[0], freed: daysBetween(a.day, l.day),
      hasStay: t.stays.some((s) => s.check_in === l.day && s.place.name === l.to_place.name),
    }));
  };
  const unplanned = legs.filter((l) => !l.fuel).length;
  // A short day (under half the limit) ending at an added overnight stop, followed by a long day: suggest moving the stop.
  const balances = new Map<number, Balance>();
  legs.forEach((a, i) => {
    const b = legs[i + 1];
    if (!b || !a.fuel || !b.fuel || a.mode === "car" || b.mode === "car" || a.to_place.name !== b.from_place.name) return;
    const stay = t.stays.find((s) => s.added && s.check_in === a.day && s.check_out === b.day && s.place.name === a.to_place.name);
    if (!stay || a.fuel.route_km >= dayKm / 2 || b.fuel.route_km < dayKm * 0.75) return;
    balances.set(a.id, { legA: a.id, legB: b.id, labelA: tripDay(start, a.day), labelB: tripDay(start, b.day), aKm: a.fuel.route_km, bKm: b.fuel.route_km, stop: a.to_place.name.split(",")[0] });
  });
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
      {[...balances.values()].map((b) => (
        <div key={b.legA} className="rounded-xl border border-sun bg-sun-light p-3 text-sm">
          {b.labelA.split(" · ")[0]} is short and {b.labelB.split(" · ")[0]} is long.{" "}
          <a href={`#leg-${b.legA}`} className="font-medium underline">See the suggestion</a>
        </div>
      ))}
      {unplanned > 0 && (
        <p className="text-sm text-sun">{unplanned === 1 ? "1 day has" : `${unplanned} days have`} no fuel plan yet, so {unplanned === 1 ? "its" : "their"} distance isn&apos;t checked against your limit.</p>
      )}
      <p className="muted">
        Fuel stops follow the main road route between your places (OpenStreetMap). If your GPS route is different, add via points so the
        two match. Stations come from OpenStreetMap and may be incomplete in remote areas, so check before relying on one.
      </p>
      {legs.map((l, i) => (
        <FuelLeg startDate={start} later={laterEnds(i)} balance={balances.get(l.id)} key={`${l.id}-${l.day}-${l.to_place.name}`} dayKm={dayKm} accommodations={accs} spareNights={spare(l.day, l.to_place.name)} leg={{ ...l, fuel_at: l.fuel_at ? new Date(l.fuel_at).toISOString() : null }}
          vehicles={vs.filter((v) => v.active && v.kind === (l.mode === "car" ? "car" : "motorcycle"))} />
      ))}
    </>
  );
}
