import { stationsAround } from "@/lib/fuel";
import { reverseTown } from "@/lib/geo";
import { spotAround } from "@/lib/spotAround";
import { me } from "@/lib/riders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET ?lat&lon&m: the town at a spot. &fuel=1: the fuel stations around it (nearest first) for a fuel tip. &around=1: what helps a rider remember it. */
export async function GET(req: Request) {
  await me();
  const q = new URL(req.url).searchParams;
  const lat = Number(q.get("lat") ?? NaN), lon = Number(q.get("lon") ?? NaN), m = Math.min(8000, Number(q.get("m")) || 3000);
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return Response.json({ error: "No place given." }, { status: 400 });
  try {
    if (q.get("fuel")) return Response.json({ stations: (await stationsAround(lat, lon, m)).slice(0, 8) });
    if (q.get("around")) return Response.json(await spotAround(lat, lon));
    return Response.json({ place: await reverseTown(lat, lon) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
