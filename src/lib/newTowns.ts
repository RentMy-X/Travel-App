import { addDays, daysBetween } from "./dates";
import { crowKm, haversineKm } from "./geo";
import { limitState } from "./limits";
import type { PlannedLeg, PlannedStay } from "./newTrip";
import type { Leg, Place, Stay, Trip } from "./types";
import { samePlace } from "./visits";

type T = { trip: Trip; legs: Leg[]; stays: Stay[] };

/** The night a ride ends with, if there is one. */
const nightAfter = (stays: Stay[], l: Leg) => stays.find((s) => s.check_in === l.day && s.place.name === l.to_place.name);

/** The night after a ride, when it is one night, not on fixed days, with a ride after it. */
function oneNight({ legs, stays }: Pick<T, "legs" | "stays">, l: Leg): Stay | null {
  const s = nightAfter(stays, l), next = legs[legs.indexOf(l) + 1];
  return s && next && l.mode !== "air" && next.mode !== "air" && !s.fixed
    && daysBetween(s.check_in, s.check_out) === 1 && next.from_place.name === l.to_place.name ? s : null;
}

/** That night, when it is in a town the app chose. */
export function appNight(t: Pick<T, "legs" | "stays">, l: Leg): Stay | null {
  const s = oneNight(t, l);
  return s?.added && !s.keep ? s : null;
}

/** The place furthest from the start: where the trip goes. */
export function destination({ legs, stays }: Pick<T, "legs" | "stays">): Place {
  const start = legs[0].from_place, end = legs[legs.length - 1].to_place;
  const far = (p: Place) => haversineKm([start.lat, start.lon], [p.lat, p.lon]);
  return [...stays.map((s) => s.place), end].reduce((a, p) => (far(p) > far(a) ? p : a));
}

/** The daily limit the towns fit, or null when there is no question about them. */
const townsFor = (trip: Trip) => trip.towns_km ?? trip.towns_from ?? null;
/** The rider can ride further a day now than the towns were chosen for. */
export const bigger = (trip: Trip, limit: number) => { const was = townsFor(trip); return was != null && limit > was; };

/**
 * The rides whose night in between may move: one night in a town the app chose, still to come. Longer stays, towns the
 * rider picked and the days up to today stay (Jesse, Dec 25).
 * `all`: for a bigger bike the towns the rider picked for one night move too; only the destination, rest days and fixed days stay
 * (Jesse, Dec 26). On a loop the rider's own places are the trip itself, so there only nights that split a long ride move.
 */
function movable(t: T, today: string, all = false): Set<Leg> {
  const dest = all && t.legs.length ? destination(t) : null;
  return new Set(t.legs.filter((l) => {
    // The day before and after: a day with its own maximum starts and ends where it is.
    if (l.day <= today || l.own_km || t.legs[t.legs.indexOf(l) + 1]?.own_km) return false;
    if (!dest) return !!appNight(t, l);
    const s = oneNight(t, l);
    return !!s && (t.trip.direction === "circular" ? s.added : !samePlace(s.place, dest));
  }));
}

/** Whether new towns for a bigger limit could save a riding day. If not, there is no point in asking. */
export function savesDays(t: T, limit: number, today: string, limitOf: (l: Leg) => { maxHours: number; hours?: { total: number } }): boolean {
  const moves = movable(t, today, true);
  let km = 0, rides = 0, days = 0; // `days`: by riding hours
  for (const l of t.legs) {
    km += l.fuel?.route_km ?? 1.25 * crowKm([l.from_place, ...l.via, l.to_place]);
    const h = limitOf(l);
    days += (h.hours?.total ?? 0) / h.maxHours;
    rides++;
    if (moves.has(l)) continue;
    if (rides > 1 && Math.ceil(Math.max(km / limit, days)) < rides) return true;
    km = rides = days = 0;
  }
  return false;
}

/** Ask "New towns?": this trip's towns are for another daily limit than the one it has now. */
export function askNewTowns(t: T, limit: number, today: string): boolean {
  const more = bigger(t.trip, limit);
  if (t.trip.suggest_stops || t.trip.towns_km === limit || !(more || t.trip.towns_km != null)) return false;
  return movable(t, today, more).size > 0 || t.legs.some((l) => l.day > today && ["over", "far"].includes(limitState(l, limit)));
}

/**
 * A change to `limit` km a day plans the trip again without asking (Jesse, Dec 25): the towns the app chose are too far
 * apart for it. Towns chosen for shorter days still fit, so then the app only asks (askNewTowns).
 */
export const mustReplan = (trip: Pick<Trip, "suggest_stops" | "towns_km" | "end_date">, limit: number, today: string): boolean =>
  !trip.suggest_stops && trip.towns_km != null && limit < trip.towns_km && trip.end_date >= today;

/** Other roads for the trip change where the app's own towns should be, and whether the long rides need one. */
export const movesTowns = (t: T, today: string): boolean => !t.trip.suggest_stops && t.trip.towns_km != null && t.trip.end_date >= today;

/**
 * Whether a ride without a night on the way may get one when the app plans by itself: only from the start to the destination
 * or back. A ride to or from another town the rider chose stays, with the usual warning when it is too long (Jesse, Dec 25).
 */
function direct(t: T): (l: Leg) => boolean {
  if (t.trip.direction === "circular") return () => false;
  const start = t.legs[0].from_place, end = t.legs[t.legs.length - 1].to_place, dest = destination(t);
  const main = (p: Place) => [start, end, dest].some((m) => samePlace(m, p));
  return (l) => main(l.from_place) && main(l.to_place);
}

/** A visit after which the rider rode on: with other days, that is a new question. */
const asked = (p: Place): Place => ({ name: p.name, lat: p.lat, lon: p.lon, ...(p.visit ? { visit: p.visit } : {}), ...(p.back ? { back: true } : {}), ...(p.scenic ? { scenic: true } : {}) });

/**
 * The trip without the app's own towns, ready to be split into days again. `fixed` rides are left as they are.
 * `auto`: the app plans again without asking, so it adds no night between towns the rider chose.
 * `drop`: only the rides through these places change, and they no longer go there.
 */
export function withoutTowns(t: T, limit: number, today: string, auto = false, drop?: Place[]): { legs: PlannedLeg[]; stays: PlannedStay[] } {
  const all = movable(t, today, !auto && !drop && bigger(t.trip, limit));
  const only = drop && new Set(t.legs.filter((l) => l.via.some((v) => drop.includes(v))));
  // The whole ride such a day belongs to: the days before and after it, up to a night that stays.
  if (only) for (const l of [...only]) {
    const i = t.legs.indexOf(l);
    for (let j = i; j > 0 && all.has(t.legs[j - 1]); j--) only.add(t.legs[j - 1]);
    for (let j = i; all.has(t.legs[j]); j++) only.add(t.legs[j + 1]);
  }
  const gone = only ? new Set([...all].filter((l) => only.has(l))) : all;
  const viaOf = (l: Leg) => (drop ? l.via.filter((v) => !drop.includes(v)) : l.via);
  // A scenic road (lib/scenicRoads.ts) goes with the towns: the app looks for one again.
  const own = (r: PlannedLeg): PlannedLeg => (r.fixed ? r : { ...r, via: r.via.filter((v) => !v.scenic) });
  const splits = auto ? direct(t) : () => true;
  const legs: PlannedLeg[] = [];
  let open: PlannedLeg | null = null;
  for (const l of t.legs) {
    const joined: PlannedLeg | null = open;
    // A ride made of several days gets the last one's day, so that the night at its end is still found.
    const ride: PlannedLeg = joined
      ? { ...joined, day: l.day, to: l.to_place, via: [...joined.via, ...(l.from_place.visit ? [l.from_place] : []), ...viaOf(l)].map(asked) }
      : { day: l.day, from: l.from_place, to: l.to_place, via: viaOf(l), fixed: only ? !only.has(l) : l.mode === "air" || l.day <= today || !!l.own_km || limitState(l, limit) === "accepted" || !splits(l) };
    if (gone.has(l)) open = own({ ...ride, fixed: false });
    else { legs.push(own(ride)); open = null; }
  }
  const dropped = new Set([...gone].map((l) => nightAfter(t.stays, l)));
  return { legs, stays: t.stays.filter((s) => !dropped.has(s)).map((s) => ({ place: s.place, check_in: s.check_in, check_out: s.check_out, added: s.added, ...(s.fixed ? { fixed: s.check_in } : {}) })) };
}

/**
 * Places a there-and-back trip rides through once more, only because the app used to put every town on the way there on the
 * way back too (Jesse, Dec 26: that must not be assumed). Not the ones the rider asked for (`back`), and only days to come.
 */
export function passedAgain({ trip, legs }: Pick<T, "trip" | "legs">, today: string): Place[] {
  if (trip.direction !== "return" || trip.towns_km == null || trip.suggest_stops) return [];
  const been: Place[] = [], again: Place[] = [];
  for (const l of legs) {
    if (l.mode !== "air" && l.day > today) again.push(...l.via.filter((v) => !v.back && !v.scenic && been.some((b) => samePlace(b, v))));
    been.push(...l.via, l.to_place);
  }
  return again;
}

/** The new last day: days after the last ride or night, if any, are kept. */
export function newEnd({ trip, legs, stays }: T, plannedEnd: string): string {
  const last = [legs[legs.length - 1].day, ...stays.map((s) => s.check_out)].sort().pop()!;
  return addDays(plannedEnd, Math.max(0, daysBetween(last, trip.end_date)));
}
