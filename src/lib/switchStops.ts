import { addDays, daysBetween } from "./dates";
import type { Leg, Place, Stay, Visit } from "./types";
import { samePlace } from "./visits";

/**
 * Stops and nights (Jesse, Dec 30): on a trip that exists already, the rider switches each stop between riding through, a visit and a night.
 * A night that goes joins the rides before and after it, and later days move earlier; a new night splits a ride, and later days move back. The start stays.
 */
export type Kind = "through" | Visit | "sleep";
/** Which stop: `at` is its place on the ride's way, or "end" for where the ride ends. */
export type Switch = { leg: string; at: number | "end"; kind: Kind };
type L = Pick<Leg, "id" | "day" | "mode" | "from_place" | "to_place" | "via">;
type S = Pick<Stay, "id" | "place" | "check_in" | "check_out">;
export type Stop = { leg: string; at: number | "end"; place: Place; day: string; kind: Kind; nights: number };

const kindOf = (p: Place): Kind => p.visit ?? "through";
export const keyOf = (s: Pick<Stop, "leg" | "at">) => `${s.leg}:${s.at}`;

/** The stops that can be switched, in riding order: not the start and the finish, days already ridden, flights, or the turn-off of a side road. */
export function stopsOf(legs: L[], today: string): Stop[] {
  return legs.flatMap((l, i): Stop[] => {
    if (l.mode === "air" || l.day < today) return [];
    const leg = String(l.id), next = legs[i + 1];
    const out: Stop[] = l.via.flatMap((place, at) => (place.side === "past" ? [] : [{ leg, at, place, day: l.day, kind: kindOf(place), nights: 0 }]));
    if (next && next.mode === l.mode && samePlace(l.to_place, next.from_place)) {
      const nights = daysBetween(l.day, next.day);
      out.push({ leg, at: "end", place: l.to_place, day: l.day, kind: nights > 0 ? "sleep" : kindOf(next.from_place), nights });
    }
    return out;
  });
}

/** A place as it is on the way: the rider chose it, so it stays when the app looks at the towns again. */
function passing(p: Place, kind: Kind, wasVia: boolean): Place {
  const bare: Place = { name: p.name, lat: p.lat, lon: p.lon, back: true };
  if (kind === "2h" || kind === "half") return { ...bare, visit: kind };
  return { ...bare, ...(wasVia && p.scenic ? { scenic: true } : {}), ...(wasVia && p.side ? { side: p.side } : {}) };
}

/** One ride of the new days. `id` null: a new one, with the bike and roads of `of`. `road`: its places changed, so it needs a new plan. `whole`: the old rides it is made of, when it has all of each. */
export type NewLeg = { id: string | null; of: string; day: string; from: Place; to: Place; via: Place[]; road: boolean; whole: string[] | null };
export type NewDays = { legs: NewLeg[]; gone: string[]; stays: { id: number; check_in: string; check_out: string }[]; dropped: number[]; added: { place: Place; check_in: string }[]; shift: number };

/** The days after these switches. Switches that change nothing, or are for a stop that can't be switched, are left out. */
export function switchStops(legs: L[], stays: S[], switches: Switch[], today: string): NewDays {
  const can = new Map(stopsOf(legs, today).map((s) => [keyOf(s), s]));
  const want = new Map(switches.flatMap((w) => { const s = can.get(keyOf(w)); return s && s.kind !== w.kind ? [[keyOf(w), w.kind] as const] : []; }));
  const out: NewLeg[] = [], gone: string[] = [], added: NewDays["added"] = [], dropped: number[] = [], moved: NewDays["stays"] = [], seen = new Set<number>();
  let shift = 0, cur: NewLeg | null = null;
  legs.forEach((l, i) => {
    const leg = String(l.id);
    if (cur) gone.push(leg);
    const c: NewLeg = cur ?? { id: leg, of: leg, day: addDays(l.day, shift), from: l.from_place, to: l.to_place, via: [], road: false, whole: [] };
    c.whole?.push(leg);
    let ride = c;
    const sleep = (place: Place) => {
      const bare = { name: place.name, lat: place.lat, lon: place.lon };
      added.push({ place: bare, check_in: ride.day });
      out.push({ ...ride, to: bare, road: true, whole: null });
      shift += 1;
      ride = { id: null, of: leg, day: addDays(ride.day, 1), from: bare, to: l.to_place, via: [], road: true, whole: null };
    };
    l.via.forEach((v, at) => {
      const k = want.get(`${leg}:${at}`);
      if (k === "sleep") sleep(v);
      else ride.via.push(k ? passing(v, k, true) : v);
    });
    const k = want.get(`${leg}:end`), next = legs[i + 1];
    for (const s of stays) if (s.check_in === l.day && s.place.name === l.to_place.name && !seen.has(s.id)) {
      seen.add(s.id);
      if (k && k !== "sleep") dropped.push(s.id);
      else moved.push({ id: s.id, check_in: addDays(s.check_in, shift), check_out: addDays(s.check_out, shift) });
    }
    if (k && k !== "sleep") {
      ride.via.push(passing(l.to_place, k, false));
      shift -= daysBetween(l.day, next.day);
      cur = { ...ride, road: true };
      return;
    }
    cur = null;
    if (k === "sleep") { // there and back on one day: now with a night at the far end
      added.push({ place: { name: l.to_place.name, lat: l.to_place.lat, lon: l.to_place.lon }, check_in: ride.day });
      out.push({ ...ride, to: l.to_place });
      shift += 1;
    } else out.push({ ...ride, to: l.to_place });
  });
  return { legs: out, gone, stays: moved, dropped, added, shift };
}
