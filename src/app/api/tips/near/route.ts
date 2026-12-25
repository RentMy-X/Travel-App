import { stationsAround } from "@/lib/fuel";
import { reverseTown } from "@/lib/geo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET ?lat&lon&m&fuel=1: the town at a spot, and the fuel stations around it (nearest first) for a fuel tip. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const lat = Number(q.get("lat") ?? NaN), lon = Number(q.get("lon") ?? NaN), m = Math.min(8000, Number(q.get("m")) || 3000);
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return Response.json({ error: "No place given." }, { status: 400 });
  try {
    if (q.get("fuel")) return Response.json({ stations: (await stationsAround(lat, lon, m)).slice(0, 8) });
    return Response.json({ place: await reverseTown(lat, lon) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
