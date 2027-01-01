import { fuelContext } from "@/app/actions";
import { gpxSaved, routeOpened } from "@/lib/beta";
import { exactLine, gpx, halfOf } from "@/lib/gpx";
import { owns } from "@/lib/own";
import { dayContext, dayNo, short } from "@/lib/tripSteps";
import { loadTrip } from "@/lib/trips";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A day's road as a GPX file for a navigation app, whole or (?part=1, ?part=2) one half of it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  const c = await fuelContext(+id);
  if ("error" in c) return Response.json({ error: c.error }, { status: 400 });
  const t = await loadTrip(c.tripId), d = t && dayContext(t, id);
  if (!c.fuel || !d) return Response.json({ error: "This day isn't planned yet. Go back and look at it again." }, { status: 400 });
  let line: Awaited<ReturnType<typeof exactLine>>;
  try { line = await exactLine(c.points, c.fuel, c.tips.fixes); } catch (e) {
    console.error("Road for a file failed", e);
    return Response.json({ error: "The map service didn't answer. Try again in a minute." }, { status: 502 });
  }
  if (!line) return Response.json({ error: "The map service now gives another road for this day. Look for fuel stops again first, under Change this day." }, { status: 409 });
  await routeOpened(d.leg.day); await gpxSaved(d.leg.day);
  const p = new URL(req.url).searchParams.get("part"), part = p === "1" ? 1 : p === "2" ? 2 : null;
  const name = `${dayNo(d.start, d.leg.day)} ${short(d.leg.from_place.name)} to ${short(d.leg.to_place.name)}${part ? `, part ${part} of 2` : ""}`;
  return new Response(gpx(name, part ? halfOf(line, c.fuel, part) : line), {
    headers: { "Content-Type": "application/gpx+xml", "Cache-Control": "no-store", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${name.replace(/[\\/:*?"<>|]+/g, " ")}.gpx`)}` },
  });
}
