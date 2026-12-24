import { notFound } from "next/navigation";
import FuelLeg from "@/components/FuelLeg";
import { limitState } from "@/lib/limits";
import type { Balance } from "@/components/BalanceDays";
import type { LaterEnd } from "@/components/ChangeEnd";
import { dayLimits, loadTrip, options, vehicles } from "@/lib/trips";
import { daysBetween, iso, restDays, tripDay } from "@/lib/dates";
import { Fragment } from "react";
import RestDay from "@/components/RestDay";
import AutoPlan from "@/components/AutoPlan";

// Route + fuel station lookups can take a while when the public servers are busy.
export const maxDuration = 300;

export default async function Fuel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const vs = await vehicles();
  const limitOf = await dayLimits();
  const lim = (l: { vehicle_id: number | null }) => limitOf(l).km;
  const start = iso(t.trip.start_date);
  const accs = await options("accommodation");
  const spare = (day: string, place: string) => {
    const s = t.stays.find((x) => x.check_in === day && x.place.name === place);
    return s ? daysBetween(s.check_in, s.check_out) : 0;
  };
  const legs = t.legs.filter((l) => l.mode !== "air");
  const restStops = (j: number, d: string) => legs.slice(j).map((l) => ({
    place: l.to_place, label: tripDay(start, l.day).split(" · ")[0], freed: daysBetween(d, l.day),
    hasStay: t.stays.some((s) => s.check_in === l.day && s.place.name === l.to_place.name),
  }));
  const laterEnds = (i: number): LaterEnd[] => {
    const a = legs[i];
    return legs.slice(i + 1).map((l) => ({
      place: l.to_place, label: tripDay(start, l.day).split(" · ")[0], freed: daysBetween(a.day, l.day),
      hasStay: t.stays.some((s) => s.check_in === l.day && s.place.name === l.to_place.name),
    }));
  };
  const attention = legs.flatMap((l): { l: (typeof legs)[number]; kind: "unplanned" | "long" | "short" }[] => {
    if (l.mode === "car") return [];
    if (!l.fuel) return [{ l, kind: "unplanned" }];
    if (["over", "far"].includes(limitState(l, lim(l)))) return [{ l, kind: "long" }];
    if (l.fuel.route_km < lim(l) / 2) return [{ l, kind: "short" }];
    return [];
  });
  // A short day (under half the limit) ending at an added overnight stop, followed by a long day: suggest moving the stop.
  const balances = new Map<number, Balance>();
  legs.forEach((a, i) => {
    const b = legs[i + 1];
    if (!b || !a.fuel || !b.fuel || a.mode === "car" || b.mode === "car" || a.to_place.name !== b.from_place.name) return;
    const stay = t.stays.find((s) => s.added && s.check_in === a.day && s.check_out === b.day && s.place.name === a.to_place.name);
    if (!stay || a.fuel.route_km >= lim(a) / 2 || b.fuel.route_km < lim(b) * 0.75) return;
    balances.set(a.id, { legA: a.id, legB: b.id, labelA: tripDay(start, a.day), labelB: tripDay(start, b.day), aKm: a.fuel.route_km, bKm: b.fuel.route_km, stop: a.to_place.name.split(",")[0] });
  });
  return (
    <>
      {attention.length > 0 && (
        <div className="rounded-xl border-2 border-alert bg-white p-3">
          <p className="font-bold text-alert">The following days need attention:</p>
          <ul className="mt-1 space-y-1 text-sm">
            {attention.map(({ l, kind }) => (
              <li key={l.id}>
                <a href={`#leg-${l.id}`} className="font-medium underline">{tripDay(start, l.day)}</a>
                {" · "}
                {kind === "long" && <span className="font-bold text-alert">Long day: {l.fuel!.route_km} km, {l.fuel!.route_km - lim(l)} km over your {lim(l)} km limit</span>}
                {kind === "short" && <span className="font-medium text-sun">Short day: {l.fuel!.route_km} km{balances.has(l.id) ? " (see the suggestion)" : ""}</span>}
                {kind === "unplanned" && <span className="muted">Attention needed</span>}
              </li>
            ))}
          </ul>
          {attention.some((a) => a.kind !== "unplanned") && <p className="muted mt-2 text-xs">Each day uses its bike&apos;s daily limit. A short day is under half of it.</p>}
        </div>
      )}
      <p className="muted">
        Fuel stops follow the main road route between your places (OpenStreetMap). If your GPS route is different, add via points so the
        two match. Refueling Points come from OpenStreetMap and may be incomplete in remote areas, so check before relying on one.
      </p>
      <AutoPlan days={legs.filter((l) => !l.fuel && l.vehicle_id).map((l) => ({ id: l.id, failed: !!l.fuel_error, label: tripDay(start, l.day).split(" · ")[0], sig: `${l.id}:${l.from_place.name}:${l.to_place.name}:${l.via.map((v) => v.name).join("/")}:${l.vehicle_id}` }))} />
      {legs.map((l, i) => (
        <Fragment key={l.id}>
        <FuelLeg firstDay={i === 0} border={limitOf(l).border} fullKm={limitOf(l).fullKm} twisty={limitOf(l).twisty} ferryLimit={limitOf(l).ferry} finalEnd={i === legs.length - 1 ? l.to_place.name.split(",")[0] : undefined} earlierStays={t.stays.filter((s) => s.check_out <= l.day && daysBetween(s.check_in, s.check_out) >= 2)
          .map((s) => ({ id: s.id, name: s.place.name.split(",")[0], nights: daysBetween(s.check_in, s.check_out) }))} startDate={start} later={laterEnds(i)} balance={balances.get(l.id)} key={`${l.id}-${l.day}-${l.to_place.name}`} dayKm={lim(l)} limitBike={limitOf(l).bike} accommodations={accs} spareNights={spare(l.day, l.to_place.name)} leg={{ ...l, fuel_at: l.fuel_at ? new Date(l.fuel_at).toISOString() : null }}
          vehicles={vs.filter((v) => v.active && v.kind === (l.mode === "car" ? "car" : "motorcycle"))} />
        {restDays(l.day, legs[i + 1]?.day).map((d) => (
          <section key={d} className="card">
            <p className="font-semibold">{tripDay(start, d)}: {l.to_place.name.split(",")[0]}</p>
            <p className="muted text-sm">No riding: rest day.</p>
            <RestDay legId={legs[i + 1].id} day={d} dayLabel={tripDay(start, d).split(" · ")[0]} stops={restStops(i + 1, d)} />
          </section>
        ))}
        </Fragment>
      ))}
    </>
  );
}
