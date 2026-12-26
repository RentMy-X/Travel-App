import { loadTrip, dayLimits } from "@/lib/trips";
import { routeLine, townsNear } from "@/lib/fuel";
import type { FuelPlan } from "@/lib/types";
import { planStops } from "@/lib/replan";
import { today } from "@/lib/dates";
import { owns } from "@/lib/own";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Work out a new set of overnight stops for the trip's bike. Changes nothing: the rider accepts it separately. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("trips", id))) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { keep?: string[] };
  const t = await loadTrip(+id);
  if (!t) return Response.json({ error: "This trip no longer exists." }, { status: 404 });
  const road = t.legs.filter((l) => l.mode !== "air");
  if (!road.length) return Response.json({ error: "This trip has no riding days." }, { status: 400 });
  const limit = (await dayLimits())({ vehicle_id: road[0].vehicle_id, trip_id: id }).km;
  const keep = body.keep ?? t.stays.filter((s) => s.keep).map((s) => String(s.id));
  try {
    // Days without a planned route (for example just after a bike change) get their road looked up here, without fuel stops.
    for (const l of road) {
      if (l.fuel?.line?.length) continue;
      const r = await routeLine([l.from_place, ...l.via, l.to_place]);
      l.fuel = { ...r, vehicle: "", refuel_km: 0, max_km: 0, stops: [], final_gap_km: 0, warnings: [] } as FuelPlan;
    }
    const plan = await planStops({ start: t.trip.start_date, end: t.trip.end_date, direction: t.trip.direction, legs: road, stays: t.stays, keepIds: keep }, limit, today(), townsNear);
    return Response.json(plan);
  } catch (e) {
    return Response.json({ error: `The towns along the route could not be looked up (${(e as Error).message}). Try again in a minute.` }, { status: 502 });
  }
}
