import { routeLine } from "@/lib/fuel";
import { rideClock } from "@/lib/hours";
import type { Place } from "@/lib/types";
import { me } from "@/lib/riders";
import { loadFixes } from "@/lib/roadsDb";
import { riderLevel } from "@/lib/trips";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Road distance and riding hours of a ride, for the number of riding days on Plan a trip. `calm`: off motorways, for the rider's own maximum. */
export async function POST(req: Request) {
  await me();
  const { points, calm } = (await req.json().catch(() => ({}))) as { points?: Place[]; calm?: boolean };
  if (!Array.isArray(points) || points.length < 2 || points.length > 30 || points.some((p) => !Number.isFinite(p?.lat) || !Number.isFinite(p?.lon))) return Response.json({ error: "Two places are needed." }, { status: 400 });
  try {
    const r = await routeLine(points, await loadFixes(), null, calm === true);
    return Response.json({ km: r.route_km, hours: rideClock(r, (await riderLevel()).level).total });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
