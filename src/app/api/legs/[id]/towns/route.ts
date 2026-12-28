import { sql } from "@/lib/db";
import { dayLimits, isCalm, loadTrip, ridingLevels } from "@/lib/trips";
import { nightLookups, routeLine, townsNear, type TownOption } from "@/lib/fuel";
import { cityOf } from "@/lib/cities";
import { haversineKm } from "@/lib/geo";
import { borderCountries } from "@/lib/borders";
import { borderDayKm, HOURS_SLACK } from "@/lib/limits";
import { joinTar, minutesOf, rideClock } from "@/lib/hours";
import { offOf, visitCosts } from "@/lib/visits";
import { owns } from "@/lib/own";
import { roadLike, wanted } from "@/lib/roads";
import { loadFixes } from "@/lib/roadsDb";
import { joinSurfaces, type Surface } from "@/lib/gravel";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Towns along this day's route and the next day's, within the bike's daily reach from where the day starts,
 * with the distance to each: for picking a new end for the day without knowing the route. ?beds=1: only towns that have a place to sleep.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  const [row] = await sql<{ trip_id: number }[]>`select trip_id from travel.legs where id = ${id}`;
  if (!row) return Response.json({ error: "That day no longer exists." }, { status: 404 });
  const t = await loadTrip(Number(row.trip_id));
  const legs = t!.legs.filter((l) => l.mode !== "air");
  const i = legs.findIndex((l) => String(l.id) === String(id));
  if (i < 0) return Response.json({ error: "That day no longer exists." }, { status: 404 });
  const timed = (await dayLimits())(legs[i], true), dl = timed.hours?.byKm ?? timed; // a longer day chosen for this road doesn't count for a new one
  // Towns before the border are judged without the border reduction, towns past it with it (Jesse, Dec 23).
  // What comes off for twisty road applies to both.
  const twistOff = dl.twisty && !dl.twisty.kept ? 1 - dl.twisty.off : 1;
  // Towns before a visit are judged without the time it takes, towns past it with it.
  const costs = visitCosts(legs[i], dl);
  const visitOff = costs ? costs.morning + costs.visits.reduce((a, v) => a + v.cost, 0) : 0;
  const spent = (km: number) => (costs ? costs.morning + costs.visits.filter((v) => v.km < km).reduce((a, v) => a + v.cost, 0) : 0);
  const ferryShare = dl.ferry?.time === "2h" ? 0.75 : dl.ferry?.time === "half" ? 0.5 : 1;
  const own = dl.own ?? Infinity, open = dl.own && dl.km === dl.own ? dl.own : dl.border && dl.fullKm ? Math.round(Math.round(dl.fullKm * ferryShare) * twistOff) : Math.round(dl.km + visitOff);
  const limit = Math.min(own, open);
  // Over a border: the full day cut first, then the ferry and twisty shares, as on the day itself. The next day's road can cross one too.
  const full = dl.own ? (await dayLimits())({ vehicle_id: legs[i].vehicle_id }).km : dl.fullKm ?? limit / (ferryShare * twistOff);
  const over = (countries: string[] | null) => (countries ? Math.min(limit, Math.round(borderDayKm(full, countries) * ferryShare * twistOff)) : limit);
  try {
    // This day's road, then the next days' until the bike's reach is covered.
    const parts: { line: [number, number][]; route_km: number; ride_min?: number; tar_kmh?: number | null; twisty_km?: number; twisty_at?: [number, number][]; surface?: Surface | null }[] = [], fixes = await loadFixes();
    let km = 0;
    for (let j = i; j < legs.length && km < limit; j++) {
      const l = legs[j];
      const p = l.fuel?.line?.length ? l.fuel : await routeLine([l.from_place, ...l.via, l.to_place], fixes, wanted(roadLike(t!.trip, l)), isCalm(t!.trip, l));
      parts.push(p);
      km += p.route_km;
    }
    const line = parts.flatMap((p, j) => (j ? p.line.slice(1) : p.line));
    let lineKm = 0;
    for (let k = 1; k < line.length; k++) lineKm += haversineKm(line[k - 1], line[k]);
    const scale = km / (lineKm || 1); // road km per straight-line km
    // The hours of the day run out too (Jesse, Dec 26): the first of the two counts. Visits take their share of them as well.
    const froms = parts.map((_, j) => parts.slice(0, j).reduce((a, p) => a + p.route_km, 0));
    const clock = rideClock({ line, route_km: km, ride_min: parts.reduce((a, p) => a + minutesOf(p), 0), tar_kmh: joinTar(parts), twisty_km: parts.reduce((a, p) => a + (p.twisty_km ?? 0), 0),
      twisty_at: parts.flatMap((p, j) => (p.twisty_at ?? []).map(([a, b]): [number, number] => [a + froms[j], b + froms[j]])), surface: joinSurfaces(parts.map((p) => p.surface), froms) }, (await ridingLevels())(legs[i].trip_id));
    const dayHours = dl.maxHours * ferryShare;
    const hoursAt = (k: number) => dayHours - dl.maxHours * (costs ? offOf(legs[i].from_place) + costs.visits.filter((v) => v.km < k).reduce((a, v) => a + offOf(v.place), 0) : 0);
    const inTime = clock.total <= dayHours ? Infinity : Math.round(clock.reach(0, dayHours));
    const reach = Math.min(limit, inTime, km) / scale;
    const borderLimit = over(borderCountries(line));
    // Not the city the trip ends in: a night there, a few km before home, is no use, and home itself is offered (Jesse, Dec 27).
    const endCity = cityOf(legs[legs.length - 1].to_place)?.name;
    const seen = new Map<string, TownOption>();
    for (const f of [0.55, 0.7, 0.85, 0.97]) {
      for (const town of await townsNear(line, reach * f)) {
        const off = town.off ?? 0;
        if (seen.has(town.name) || town.name === endCity || town.km * scale + off > limit + 5) continue;
        if (clock.at(town.km * scale + off) > hoursAt(town.km * scale) + HOURS_SLACK) continue;
        if (limit > borderLimit && town.km * scale + off > borderLimit + 5 && town.km * scale + off > over(bordersBefore(line, town.km)) + 5) continue;
        if (costs && town.km * scale + off > limit - spent(town.km * scale) + 5) continue;
        seen.set(town.name, { ...town, km: Math.round(town.km * scale + off) });
      }
    }
    if (new URL(req.url).searchParams.get("beds")) {
      const { has } = nightLookups();
      for (const [k, town] of seen) if ((await has(town))?.beds === 0) seen.delete(k);
    }
    return Response.json({ limit: Math.min(limit, inTime), borderLimit: Math.min(limit, inTime) > borderLimit ? borderLimit : undefined, visits: visitOff > 0 || undefined, towns: [...seen.values()].sort((a, b) => a.km - b.km) });
  } catch (e) {
    return Response.json({ error: `Towns along the route could not be looked up (${(e as Error).message}).` }, { status: 502 });
  }
}

/** The countries of the route up to `km` (straight-line km along the line), or null without a border before it. */
function bordersBefore(line: [number, number][], km: number): string[] | null {
  let c = 0, k = 1;
  for (; k < line.length && c < km; k++) c += haversineKm(line[k - 1], line[k]);
  return borderCountries(line.slice(0, k));
}
