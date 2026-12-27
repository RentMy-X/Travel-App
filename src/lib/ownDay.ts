import type { TownPlan } from "./changeTrip";
import { addDays } from "./dates";
import { sql } from "./db";
import { nightLookups, routeLine } from "./fuel";
import { ownMost, stretchKm } from "./limits";
import type { PlannedLeg } from "./newTrip";
import { roadLike, wanted } from "./roads";
import { loadFixes } from "./roadsDb";
import { townsAlong } from "./suggestStops";
import { type loadTrip, maxRideHours, ridingLevels } from "./trips";
import type { Leg, Place } from "./types";
import { cumulative, nearestKm, offOf, samePlace } from "./visits";

type T = NonNullable<Awaited<ReturnType<typeof loadTrip>>>;

/**
 * One day with the rider's own maximum (Jesse, Dec 27): it ends in a closer town, and the rider goes on to where it used to end the next day, at
 * the trip's usual pace. Everything after it moves a day. Null when no town is needed, or none was found: then only the maximum is saved, and a
 * day that is too long says so. `full`: the bike's own limit.
 */
export async function shortenDay(t: T, leg: Leg, own: number, full: number): Promise<TownPlan | null> {
  const places = [leg.from_place, ...leg.via, leg.to_place], fixes = await loadFixes();
  const r = await routeLine(places, fixes, wanted(roadLike(t.trip, leg)), true);
  if (r.route_km <= ownMost(own)) return null;
  const cum = cumulative(r.line), night = nightLookups();
  const at = leg.via.map((place) => ({ place, at: nearestKm(r.line, cum, place) }));
  const share = (p: Place) => Math.max(0, 1 - (full * (1 - offOf(p))) / own); // as in lib/suggestStops.ts
  const visits = at.filter((v) => v.place.visit).map((v) => ({ ...v, off: share(v.place) })).sort((a, b) => a.at - b.at);
  const [town] = await townsAlong(r.line, r.route_km, own, night.towns, places.map((p) => p.name), night.has, visits, share(leg.from_place), stretchKm(own, "own"), undefined, [],
    await maxRideHours(), r, (await ridingLevels())(t.trip.id), Math.max(full, own + 1), 1);
  if (!town) return null;
  const place: Place = { name: town.name, lat: town.lat, lon: town.lon };
  const left = at.filter((v) => !samePlace(v.place, place));
  const road = leg.road_pref ?? null;
  const legs = t.legs.flatMap((l): PlannedLeg[] => {
    const same = { from: l.from_place, to: l.to_place, via: l.via };
    if (l.seq < leg.seq) return [{ day: l.day, ...same }];
    if (l.seq > leg.seq) return [{ day: addDays(l.day, 1), ...same }];
    return [
      { day: l.day, from: l.from_place, to: place, via: left.filter((v) => v.at < town.km).map((v) => v.place), own, road },
      { day: addDays(l.day, 1), from: town.visit ? { ...place, visit: town.visit.place.visit } : place, to: l.to_place, via: left.filter((v) => v.at >= town.km).map((v) => v.place), own: null, road },
    ];
  });
  const stays = t.stays.map((s) => {
    const n = s.check_in >= leg.day ? 1 : 0;
    return { place: s.place, check_in: addDays(s.check_in, n), check_out: addDays(s.check_out, n), added: s.added, ...(s.fixed ? { fixed: s.check_in } : {}) };
  });
  const i = stays.findIndex((s) => s.check_in > leg.day);
  stays.splice(i < 0 ? stays.length : i, 0, { place, check_in: leg.day, check_out: addDays(leg.day, 1), added: true });
  return { legs, stays, end: addDays(t.trip.end_date, 1) };
}

/** Only the maximum of a day (null: the trip's own pace again); the day gets its road and fuel stops anew. */
export const setOwnDay = (legId: number, own: number | null) => sql`
  update travel.legs set own_km = ${own}::int, fuel = null, fuel_error = null, over_ok_km = null where id = ${legId}`;
