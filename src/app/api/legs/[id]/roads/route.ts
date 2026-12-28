import { fuelContext } from "@/app/actions";
import { compareRoads } from "@/lib/fuel";
import { gravelKm, unknownKm } from "@/lib/gravel";
import { hoursText, HOURS_SLACK } from "@/lib/limits";
import { owns } from "@/lib/own";
import type { RoadChoice } from "@/lib/roads";
import { dayLimits, loadTrip } from "@/lib/trips";
import { units } from "@/lib/myUnits";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The roads a day can take, side by side: the usual one, mostly tar and mostly gravel. Nothing is saved. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await units();
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  const c = await fuelContext(+id);
  if ("error" in c) return Response.json({ error: c.error }, { status: 400 });
  const leg = (await loadTrip(c.tripId))!.legs.find((l) => String(l.id) === id)!, limitOf = await dayLimits();
  try {
    const roads = await compareRoads(c.points, c.ferry, c.tips.fixes, c.tips.calm);
    const out = (["usual", "tar", "gravel"] as const).map((road): RoadChoice => {
      const r = roads[road], lim = limitOf({ ...leg, fuel: r, over_ok_km: null }), h = lim.hours;
      return {
        road, km: r.route_km, gravel: gravelKm(r.surface), unknown: unknownKm(r.surface), hours: h ? hoursText(h.total) : "", park: r.pref?.park_km ?? 0,
        same: road !== "usual" && !r.pref?.guide,
        over: h && h.total > h.max + HOURS_SLACK ? `Over your ${hoursText(h.max)}` : r.route_km > lim.km && !h?.binds ? `Over your ${u.d(lim.km)}` : "",
      };
    });
    return Response.json({ roads: out, found: roads.tar.pref!.found && roads.gravel.pref!.found });
  } catch (e) {
    console.error("Comparing roads failed", e);
    return Response.json({ error: "The roads could not be looked up. Try again in a minute." }, { status: 502 });
  }
}
