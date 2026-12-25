import { addDays, daysBetween } from "./dates";
import { limitState } from "./limits";
import type { PlannedLeg, PlannedStay } from "./newTrip";
import type { Leg, Place, Stay, Trip } from "./types";

type T = { trip: Trip; legs: Leg[]; stays: Stay[] };

/** The night a ride ends with, if there is one. */
const nightAfter = (stays: Stay[], l: Leg) => stays.find((s) => s.check_in === l.day && s.place.name === l.to_place.name);

/** The night after a ride, when it is one night in a town the app chose, with a ride after it. */
export function appNight({ legs, stays }: Pick<T, "legs" | "stays">, l: Leg): Stay | null {
  const s = nightAfter(stays, l), next = legs[legs.indexOf(l) + 1];
  return s && next && l.mode !== "air" && next.mode !== "air" && s.added && !s.keep
    && daysBetween(s.check_in, s.check_out) === 1 && next.from_place.name === l.to_place.name ? s : null;
}

/**
 * The rides whose night in between may move: one night in a town the app chose, still to come. Longer stays, towns the
 * rider picked and the days up to today stay (Jesse, Dec 25).
 */
const movable = (t: T, today: string): Set<Leg> => new Set(t.legs.filter((l) => l.day > today && !!appNight(t, l)));

/** Ask "Suggest new towns?": the app chose this trip's towns for another daily limit than the one it has now. */
export function askNewTowns(t: T, limit: number, today: string): boolean {
  if (t.trip.suggest_stops || t.trip.towns_km == null || t.trip.towns_km === limit) return false;
  return movable(t, today).size > 0 || t.legs.some((l) => l.day > today && ["over", "far"].includes(limitState(l, limit)));
}

/** A visit after which the rider rode on: with other days, that is a new question. */
const asked = (p: Place): Place => ({ name: p.name, lat: p.lat, lon: p.lon, ...(p.visit ? { visit: p.visit } : {}) });

/** The trip without the app's own towns, ready to be split into days again. `fixed` rides are left as they are. */
export function withoutTowns(t: T, limit: number, today: string): { legs: PlannedLeg[]; stays: PlannedStay[] } {
  const gone = movable(t, today);
  const legs: PlannedLeg[] = [];
  let open: PlannedLeg | null = null;
  for (const l of t.legs) {
    const joined: PlannedLeg | null = open;
    // A ride made of several days gets the last one's day, so that the night at its end is still found.
    const ride: PlannedLeg = joined
      ? { ...joined, day: l.day, to: l.to_place, via: [...joined.via, ...(l.from_place.visit ? [l.from_place] : []), ...l.via].map(asked) }
      : { day: l.day, from: l.from_place, to: l.to_place, via: l.via, fixed: l.mode === "air" || l.day <= today || limitState(l, limit) === "accepted" };
    if (gone.has(l)) open = { ...ride, fixed: false };
    else { legs.push(ride); open = null; }
  }
  const dropped = new Set([...gone].map((l) => nightAfter(t.stays, l)));
  return { legs, stays: t.stays.filter((s) => !dropped.has(s)).map((s) => ({ place: s.place, check_in: s.check_in, check_out: s.check_out, added: s.added })) };
}

/** The new last day: days after the last ride or night, if any, are kept. */
export function newEnd({ trip, legs, stays }: T, plannedEnd: string): string {
  const last = [legs[legs.length - 1].day, ...stays.map((s) => s.check_out)].sort().pop()!;
  return addDays(plannedEnd, Math.max(0, daysBetween(last, trip.end_date)));
}
