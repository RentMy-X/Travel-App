import { routeLine } from "@/lib/fuel";
import type { Place } from "@/lib/types";
import { me } from "@/lib/riders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Road distance of a ride, for the number of riding days on Plan a trip. */
export async function POST(req: Request) {
  await me();
  const { points } = (await req.json().catch(() => ({}))) as { points?: Place[] };
  if (!Array.isArray(points) || points.length < 2 || points.length > 30 || points.some((p) => !Number.isFinite(p?.lat) || !Number.isFinite(p?.lon))) return Response.json({ error: "Two places are needed." }, { status: 400 });
  try {
    return Response.json({ km: (await routeLine(points)).route_km });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
