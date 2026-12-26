import { addDays, daysBetween } from "./dates";
import { haversineKm } from "./geo";
import { limitState } from "./limits";
import type { PlannedLeg, PlannedStay } from "./newTrip";
import type { Leg, Place, Stay, Trip } from "./types";
import { samePlace } from "./visits";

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

/**
 * A change to `limit` km a day plans the trip again without asking (Jesse, Dec 25): the towns the app chose are too far
 * apart for it. Towns chosen for shorter days still fit, so then the app only asks (askNewTowns).
 */
export const mustReplan = (trip: Pick<Trip, "suggest_stops" | "towns_km" | "end_date">, limit: number, today: string): boolean =>
  !trip.suggest_stops && trip.towns_km != null && limit < trip.towns_km && trip.end_date >= today;

/**
 * Whether a ride without a night on the way may get one when the app plans by itself: only from the start to the destination
 * or back. A ride to or from another town the rider chose stays, with the usual warning when it is too long (Jesse, Dec 25).
 */
function direct({ trip, legs, stays }: T): (l: Leg) => boolean {
  if (trip.direction === "circular") return () => false;
  const start = legs[0].from_place, end = legs[legs.length - 1].to_place;
  const far = (p: Place) => haversineKm([start.lat, start.lon], [p.lat, p.lon]);
  const dest = [...stays.map((s) => s.place), end].reduce((a, p) => (far(p) > far(a) ? p : a));
  const main = (p: Place) => [start, end, dest].some((m) => samePlace(m, p));
  return (l) => main(l.from_place) && main(l.to_place);
}

/** A visit after which the rider rode on: with other days, that is a new question. */
const asked = (p: Place): Place => ({ name: p.name, lat: p.lat, lon: p.lon, ...(p.visit ? { visit: p.visit } : {}), ...(p.back ? { back: true } : {}) });

/**
 * The trip without the app's own towns, ready to be split into days again. `fixed` rides are left as they are.
 * `auto`: the app plans again without asking, so it adds no night between towns the rider chose.
 * `drop`: only the rides through these places change, and they no longer go there.
 */
export function withoutTowns(t: T, limit: number, today: string, auto = false, drop?: Place[]): { legs: PlannedLeg[]; stays: PlannedStay[] } {
  const all = movable(t, today);
  const only = drop && new Set(t.legs.filter((l) => l.via.some((v) => drop.includes(v))));
  // The whole ride such a day belongs to: the days before and after it, up to a night that stays.
  if (only) for (const l of [...only]) {
    const i = t.legs.indexOf(l);
    for (let j = i; j > 0 && all.has(t.legs[j - 1]); j--) only.add(t.legs[j - 1]);
    for (let j = i; all.has(t.legs[j]); j++) only.add(t.legs[j + 1]);
  }
  const gone = only ? new Set([...all].filter((l) => only.has(l))) : all;
  const viaOf = (l: Leg) => (drop ? l.via.filter((v) => !drop.includes(v)) : l.via);
  const splits = auto ? direct(t) : () => true;
  const legs: PlannedLeg[] = [];
  let open: PlannedLeg | null = null;
  for (const l of t.legs) {
    const joined: PlannedLeg | null = open;
    // A ride made of several days gets the last one's day, so that the night at its end is still found.
    const ride: PlannedLeg = joined
      ? { ...joined, day: l.day, to: l.to_place, via: [...joined.via, ...(l.from_place.visit ? [l.from_place] : []), ...viaOf(l)].map(asked) }
      : { day: l.day, from: l.from_place, to: l.to_place, via: viaOf(l), fixed: only ? !only.has(l) : l.mode === "air" || l.day <= today || limitState(l, limit) === "accepted" || !splits(l) };
    if (gone.has(l)) open = { ...ride, fixed: false };
    else { legs.push(ride); open = null; }
  }
  const dropped = new Set([...gone].map((l) => nightAfter(t.stays, l)));
  return { legs, stays: t.stays.filter((s) => !dropped.has(s)).map((s) => ({ place: s.place, check_in: s.check_in, check_out: s.check_out, added: s.added })) };
}

/**
 * Places a there-and-back trip rides through once more, only because the app used to put every town on the way there on the
 * way back too (Jesse, Dec 26: that must not be assumed). Not the ones the rider asked for (`back`), and only days to come.
 */
export function passedAgain({ trip, legs }: Pick<T, "trip" | "legs">, today: string): Place[] {
  if (trip.direction !== "return" || trip.towns_km == null || trip.suggest_stops) return [];
  const been: Place[] = [], again: Place[] = [];
  for (const l of legs) {
    if (l.mode !== "air" && l.day > today) again.push(...l.via.filter((v) => !v.back && been.some((b) => samePlace(b, v))));
    been.push(...l.via, l.to_place);
  }
  return again;
}

/** The new last day: days after the last ride or night, if any, are kept. */
export function newEnd({ trip, legs, stays }: T, plannedEnd: string): string {
  const last = [legs[legs.length - 1].day, ...stays.map((s) => s.check_out)].sort().pop()!;
  return addDays(plannedEnd, Math.max(0, daysBetween(last, trip.end_date)));
}
