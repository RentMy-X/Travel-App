import { haversineKm } from "./geo";
import type { Leg, Place, SideRoad } from "./types";
import { cumulative, nearestKm, samePlace } from "./visits";

type Pt = [number, number];
/** A place counts as on a side road from this many km in, and is worth a question when it adds this many riding hours (Jesse, Dec 29). */
export const SIDE_KM = 10, SIDE_HOURS = 1;

/**
 * Where a day turns off the main road for a place, and rides back there the same way: the furthest point from which the way in is also
 * the way out. `km`: how far in the place is. The two ways can differ a little on the way (one-way streets, a shortcut), so only the
 * furthest point counts. `near`: how close together they have to be, in km; more for a line with few points. Null when the road goes on from there.
 */
export function turnOff(line: Pt[], place: Place, near = 0.3): { at: Pt; km: number } | null {
  if (line.length < 3) return null;
  const cum = cumulative(line), mid = nearestKm(line, cum, place), pts: { p: Pt; km: number }[] = [];
  line.forEach((p, i) => { if (!pts.length || cum[i] - pts[pts.length - 1].km >= 0.2 || i === line.length - 1) pts.push({ p, km: cum[i] }); });
  const out = pts.filter((x) => x.km > mid);
  // From the start of the day on: the first point that is passed again after the place is the turn-off.
  for (const a of pts) {
    const into = mid - a.km;
    if (into < SIDE_KM) return null;
    const again = out.find((o) => o.km - mid >= into / 2 - 3 && o.km - mid <= into * 2 + 3 && Math.abs(o.p[0] - a.p[0]) < 0.02 && haversineKm(a.p, o.p) <= near);
    if (!again) continue;
    // A round by another road back is no side road.
    const way = pts.filter((x) => x.km > a.km && x.km < mid), same = way.filter((x) => out.some((o) => o.km < again.km && Math.abs(o.p[0] - x.p[0]) < 0.02 && haversineKm(x.p, o.p) <= Math.max(near, 1)));
    return same.length >= way.length * 0.7 ? { at: a.p, km: (into + again.km - mid) / 2 } : null;
  }
  return null;
}

/** Places the rider only rides through, and hasn't answered about. A day that ends where it starts is a ride to that place and back. */
export const asksSide = (v: Place) => !v.visit && !v.side;
const roundTrip = (a: Place, b: Place) => haversineKm([a.lat, a.lon], [b.lat, b.lon]) < 5;

type Road = Omit<SideRoad, "place" | "km" | "turn">;
/** The long side roads of a day. `without`: looks up the day's road with these places instead. */
export async function sideRoads(places: Place[], line: Pt[], km: number, without: (places: Place[]) => Promise<Road>): Promise<SideRoad[]> {
  if (places.length < 3 || roundTrip(places[0], places[places.length - 1])) return [];
  const found = await Promise.all(places.slice(1, -1).map(async (v): Promise<SideRoad | null> => {
    const t = v.side === "past" ? null : turnOff(line, v);
    if (!t) return null;
    const turn: Pt = [+t.at[0].toFixed(5), +t.at[1].toFixed(5)];
    const r = await without(places.map((p) => (p === v ? { name: p.name, lat: turn[0], lon: turn[1] } : p)));
    const into = Math.round((km - r.route_km) / 2);
    return into >= SIDE_KM ? { place: { name: v.name, lat: v.lat, lon: v.lon }, km: into, turn, ...r } : null;
  }));
  return found.filter((s) => s !== null);
}

/** A day planned before the app looked for side roads, that seems to have one: its line has about one point per km. */
export const maybeSide = (l: Pick<Leg, "fuel"> & Partial<Pick<Leg, "from_place" | "to_place" | "via">>) =>
  !!l.fuel?.line && !l.fuel.side && !!l.via?.length && !!l.from_place && !!l.to_place && !roundTrip(l.from_place, l.to_place) && l.via.some((v) => asksSide(v) && turnOff(l.fuel!.line, v, 1));

/** The side road for a place of the day that the rider hasn't answered about. */
export const openSides = (l: { via?: Place[]; fuel?: { side?: SideRoad[] } | null }) => (l.fuel?.side ?? []).filter((s) => l.via?.some((v) => asksSide(v) && samePlace(v, s.place)));

/** The place on the main road where the side road starts: the day passes it, without going in. */
export const turnPlace = (v: Place, s: SideRoad): Place => {
  const { name, back, scenic } = v;
  return { name: `Turn-off to ${name}`, lat: s.turn[0], lon: s.turn[1], ...(back ? { back } : {}), ...(scenic ? { scenic } : {}), side: "past" };
};
