import { daysBetween, fmtDay, isUndated, iso } from "./dates";
import { thinLine } from "./fuel";
import { dayNo, days, short } from "./tripSteps";
import type { Leg, Stay, Trip } from "./types";
import { samePlace } from "./visits";

type Point = [number, number];
/** A town the trip sleeps in, once on the map even when it sleeps there twice: `when` has one line per stay. */
export type NightPin = { at: Point; name: string; when: string[] };
/** The whole trip for one map. `straight`: days without a road yet, or by air. */
export type TripMapData = { roads: Point[][]; straight: Point[][]; nights: NightPin[]; ends: { at: Point; name: string; text: string }[] };

export function tripMap({ trip, legs, stays }: { trip: Trip; legs: Leg[]; stays: Stay[] }): TripMapData {
  const start = iso(trip.start_date), at = (p: { lat: number; lon: number }): Point => [p.lat, p.lon];
  const hasRoad = (l: Leg) => l.mode !== "air" && (l.fuel?.line.length ?? 0) > 1;
  const nights: (NightPin & { place: Stay["place"] })[] = [];
  for (const s of stays) {
    const n = daysBetween(s.check_in, s.check_out);
    if (n < 1) continue;
    const when = `${isUndated(start) ? dayNo(start, s.check_in) : fmtDay(s.check_in, { day: "numeric", month: "short" })}${n > 1 ? `, ${days(n, "night")}` : ""}`;
    const known = nights.find((x) => samePlace(x.place, s.place));
    if (known) known.when.push(when);
    else nights.push({ place: s.place, at: at(s.place), name: short(s.place.name), when: [when] });
  }
  const first = legs[0]?.from_place, end = legs[legs.length - 1]?.to_place;
  const ends = !first || !end ? [] : samePlace(first, end) ? [{ at: at(first), name: short(first.name), text: "Start and finish" }]
    : [{ at: at(first), name: short(first.name), text: "Start" }, ...(nights.some((n) => samePlace(n.place, end)) ? [] : [{ at: at(end), name: short(end.name), text: "Finish" }])];
  return {
    roads: legs.filter(hasRoad).map((l) => thinLine(l.fuel!.line)),
    straight: legs.filter((l) => !hasRoad(l)).map((l) => [at(l.from_place), at(l.to_place)]),
    nights: nights.map(({ at, name, when }) => ({ at, name, when })), ends,
  };
}
