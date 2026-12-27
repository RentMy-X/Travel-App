import { fuelContext } from "@/app/actions";
import { spokenStop } from "@/lib/alerts";
import { exactLine } from "@/lib/gpx";
import { owns } from "@/lib/own";
import { dayContext, dayNo, short, stopName } from "@/lib/tripSteps";
import { loadTrip } from "@/lib/trips";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** One day for the "Trip alerts" phone app (android/), which keeps it for riding without signal: the exact road and its fuel stops. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Load the list again." }, { status: 404 });
  const c = await fuelContext(+id);
  if ("error" in c) return Response.json({ error: c.error }, { status: 400 });
  const t = await loadTrip(c.tripId), d = t && dayContext(t, id);
  if (!c.fuel || !d?.leg.fuel) return Response.json({ error: "This day isn't planned yet. Open it in the trip app first." }, { status: 400 });
  let line: Awaited<ReturnType<typeof exactLine>>;
  try { line = await exactLine(c.points, c.fuel, c.tips.fixes); } catch (e) {
    console.error("Road for the alerts failed", e);
    return Response.json({ error: "The map service didn't answer. Try again in a minute." }, { status: 502 });
  }
  if (!line) return Response.json({ error: "The map service now gives another road for this day. Look for fuel stops again in the trip app first, under Change this day." }, { status: 409 });
  return Response.json({
    id: +id, title: `${dayNo(d.start, d.leg.day)}: ${short(d.leg.from_place.name)} to ${short(d.leg.to_place.name)}`, route_km: c.fuel.route_km,
    stops: d.leg.fuel.stops.map((s) => ({ km: s.km, lat: s.lat, lon: s.lon, name: stopName(s.name), say: spokenStop(s) })),
    line: line.map(([lat, lon]) => [+lat.toFixed(5), +lon.toFixed(5)]),
  }, { headers: { "Cache-Control": "no-store" } });
}
