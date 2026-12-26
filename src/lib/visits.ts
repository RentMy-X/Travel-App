import { haversineKm } from "./geo";
import type { DayLimit } from "./trips";
import type { Leg, Place, Visit } from "./types";

type Pt = [number, number];

/** Stopping to see a town without sleeping there (Jesse, Dec 25): the share of the day's riding it takes, as for ferries. */
export const VISIT_OFF: Record<Visit, number> = { "2h": 0.25, half: 0.5 };
export const VISIT_TEXT: Record<Visit, string> = { "2h": "about 2 hours", half: "half a day" };
/** With less riding than this left after a visit, the rider is asked whether to sleep there. */
export const LATE_KM = 50;

export const offOf = (p: Place) => (p.visit ? VISIT_OFF[p.visit] ?? 0 : 0);
type Ride = { from: Place; via: Place[] };
/** The share of a day that its visits take together. A visit on `from` is one before leaving in the morning. */
export const visitShare = (r: Ride) => [r.from, ...r.via].reduce((a, p) => a + offOf(p), 0);
/** "Graaff-Reinet (about 2 hours)" */
export const viaText = (p: Place) => `${p.name.split(",")[0]}${p.visit ? ` (${VISIT_TEXT[p.visit]})` : ""}`;
export const samePlace = (a: Place, b: Place) => haversineKm([a.lat, a.lon], [b.lat, b.lon]) < 1;
/** The same town, also when it was found twice under slightly different names ("Onrusrivier, Overstrand" and "Onrusrivier, Western Cape"). */
export const sameTown = (a: Place, b: Place) =>
  samePlace(a, b) || (a.name.split(",")[0].trim().toLowerCase() === b.name.split(",")[0].trim().toLowerCase() && haversineKm([a.lat, a.lon], [b.lat, b.lon]) < 25);

/** How far along a line each of its points is (straight-line km). */
export function cumulative(line: Pt[]): number[] {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + haversineKm(line[i - 1], line[i]));
  return cum;
}
export const nearestKm = (line: Pt[], cum: number[], p: Place) => cum[line.reduce((b, pt, i) => (haversineKm(pt, [p.lat, p.lon]) < haversineKm(line[b], [p.lat, p.lon]) ? i : b), 0)];

/** The places a day passes, with the road km from its start. */
export function viaKm(leg: Pick<Leg, "via" | "fuel">): { place: Place; km: number }[] {
  const line = leg.fuel?.line;
  if (!line?.length) return [];
  const cum = cumulative(line), scale = leg.fuel!.route_km / (cum[cum.length - 1] || 1);
  return leg.via.map((place) => ({ place, km: Math.round(nearestKm(line, cum, place) * scale) })).sort((a, b) => a.km - b.km);
}

/** What the visits on a day cost in km, once every other reduction is known. */
export function visitCosts(leg: Pick<Leg, "from_place" | "via" | "fuel">, lim: DayLimit) {
  if (!lim.visits) return null;
  const f = lim.km / lim.visits.afterKm; // an accepted twisty day shrinks everything alike
  const cost = (p: Place) => offOf(p) * lim.visits!.baseKm * f;
  return { day: lim.visits.beforeKm * f, morning: cost(leg.from_place), visits: viaKm(leg).filter((v) => v.place.visit).map((v) => ({ ...v, cost: cost(v.place) })) };
}

export type Late = { place: Place; km: number; morning: boolean };
/**
 * The first visit that leaves too little riding for the day. `morning`: the rider only gets there at the end of the day
 * (less than half the time for the visit is left), so the visit is better done the next morning.
 */
export function lateVisit(leg: Pick<Leg, "from_place" | "via" | "fuel">, lim: DayLimit): Late | null {
  const c = visitCosts(leg, lim);
  if (!c) return null;
  // When the day doesn't get where it ends anyway (no town just after the visit, say), ask a little sooner.
  const few = (leg.fuel?.route_km ?? 0) > lim.km ? LATE_KM * 2 : LATE_KM;
  let left = c.day - c.morning;
  for (const v of c.visits) {
    const room = left - v.km;
    if (room < 0) return null; // not reached today at all: the day is simply too long
    if (room - v.cost < few && !v.place.go) return { place: v.place, km: v.km, morning: room < v.cost / 2 };
    left -= v.cost;
  }
  return null;
}
