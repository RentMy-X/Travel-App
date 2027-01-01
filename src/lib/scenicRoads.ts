import roadsRaw from "@/data/scenic-roads.json";
import raw from "@/data/known-towns.json";
import { countryAt } from "./borders";
import { cityOf } from "./cities";
import type { TownOption } from "./fuel";
import { haversineKm } from "./geo";
import { gravelKm } from "./gravel";
import type { Pace } from "./limits";
import { familiar, isMunicipality } from "./names";
import type { Road } from "./suggestStops";
import type { Leg, Place } from "./types";
import { cumulative, nearestKm, samePlace } from "./visits";

/**
 * Scenic roads and well-known towns (Jesse, Dec 28): on a leisurely trip, and with the rider's own maximum, the app doesn't take the direct road
 * but goes through towns worth seeing, as long as the ride stays within MOST of the direct one. The towns chosen are places on the way with
 * `scenic`, so the road, the fuel stops, the map and the GPX file follow by themselves. "Take the direct road" leaves them out again.
 *
 * src/data/known-towns.json: [name, lat, lon, value, good for a night, country] (scripts/towns/known.py).
 * src/data/scenic-roads.json: roads worth riding for the road itself, as the towns along them, all tar; 0 after a place that is no town. `closed`: a spot on the part that
 * is closed, and `why`. The app then never picks a road through that spot. Take both out when it opens again.
 * `months`: [first, last] month in which the whole road is open; without dates such a road isn't used, nor another one through its `shut` spots. `states`: for people only.
 */
const KNOWN = raw as unknown as [string, number, number, number, 0 | 1, string][];
const ALL = roadsRaw as unknown as { name: string; towns: [string, number, number, 0?][]; closed?: [number, number]; months?: [number, number]; shut?: [number, number][] }[];
const ROADS = ALL.filter((r) => !r.closed), CLOSED = ALL.flatMap((r) => (r.closed ? [r.closed] : []));

/** `most`: how much longer than the direct road. `gap`: km between towns; two that are closer count less. */
const RULES = { own: { most: 1.2, gap: 25 }, leisurely: { most: 1.25, gap: 70 } } as const;
/** The first try stays this far under it, because the real road is a little longer or shorter than thought. */
const FIRST = 0.97;
/** Not this close to where the ride starts or ends. */
const ENDS_KM = 25;
/** Riding into a town and out again on the same road, as a share of the day's limit. */
const SPUR = 0.08;
/** This close to a closed spot, a road goes through it. */
const CLOSED_KM = 1.5;
/** More gravel than the direct road has. */
const GRAVEL_KM = 3;
/** Whether a road that closes in winter is open in all these months (1 to 12). The season can go over New Year. */
const isOpen = (r: { months?: [number, number] }, months: number[]) => !r.months || (months.length > 0 && months.every((m) => (r.months![0] <= r.months![1] ? m >= r.months![0] && m <= r.months![1] : m >= r.months![0] || m <= r.months![1])));
/** What a longer road costs, and what a scenic road is worth, for every `gap` km. */
const COST = 0.35, SCENIC = 0.6;
/** The value of a town on a scenic road that isn't well known itself: none, it is about the road. */
const ON_ROAD = 0;
/** For the night, a well-known town may be this far from the road. */
const NIGHT_KM = 3;
const STEP = 5, MOST_TOWNS = 400, MOST_STOPS = 15, TRIES = 6;

type Town = Place & { v: number; night: boolean; country?: string; road?: number; n?: number };
export type Scenic = { via: Place[]; road: Road; more: number };
type Pt = [number, number];
const pt = (p: { lat: number; lon: number }): Pt => [p.lat, p.lon];
const km = (a: Place, b: Place) => haversineKm(pt(a), pt(b));

/** Whether the app looks for scenic roads on this trip. Not for a rider who asked for gravel, or for the direct road. */
export const wantsScenic = (pace: Pace | null | undefined, road: string | null | undefined, legs: Pick<Leg, "from_place">[] = []): "own" | "leisurely" | null =>
  (pace === "own" || pace === "leisurely") && road !== "gravel" && !legs.some((l) => l.from_place.ride === "direct") ? pace : null;

/** For the trip's screen: whether it takes scenic roads, and how much shorter the direct road is. Null: it doesn't. */
export function scenicTrip(legs: Leg[]): { km: number | null; days: number } | null {
  const rides = legs.flatMap((l) => (l.from_place.ride && l.from_place.ride !== "direct" ? [l.from_place.ride] : []));
  return rides.length ? { km: rides.reduce<number | null>((a, r) => (a == null || r.km == null ? null : a + r.km), 0), days: rides.reduce((a, r) => a + r.days, 0) } : null;
}

/** By the name the app uses. Null for a suburb, or a place inside a city: the app names towns only (lib/cities.ts). */
function named(name: string, lat: number, lon: number): Place | null {
  if (isMunicipality(name)) return null;
  const own = familiar(name, { lat, lon }), city = cityOf({ lat, lon });
  return city ? (own.split(" (")[0] === city.name.split(" (")[0] ? { name: city.name, lat: city.lat, lon: city.lon } : null) : { name: own, lat, lon };
}

/** The towns worth riding through between two places, in the order they come. */
function around(a: Place, b: Place, ratio: number, budget: number, gap: number, line: Pt[], banned: Place[], months: number[]): Town[] {
  const whole = km(a, b), found: Town[] = [];
  const fits = (lat: number, lon: number) => {
    const p = { name: "", lat, lon }, x = km(a, p), y = km(p, b);
    // Forward only: every km away from the start has to bring the rider closer to the end.
    return x > ENDS_KM && y > ENDS_KM && (x + y) * ratio <= budget && whole - y >= 0.5 * x && whole - x >= 0.5 * y && !banned.some((q) => km(p, q) < 1);
  };
  ROADS.forEach((r, road) => isOpen(r, months) && r.towns.forEach(([name, lat, lon], n) => {
    if (fits(lat, lon)) found.push({ ...(named(name, lat, lon) ?? { name, lat, lon }), v: ON_ROAD, night: false, road, n });
  }));
  const near = KNOWN.filter(([, lat, lon]) => fits(lat, lon));
  // Never over a border that the direct road doesn't cross.
  const some = line.filter((_, i) => i % 5 === 0 || i === line.length - 1), lands = new Set(some.map((p) => countryAt(...p)));
  const codes = new Set(KNOWN.filter(([, lat, lon]) => some.some((p) => Math.abs(p[0] - lat) < 0.4 && haversineKm(p, [lat, lon]) < 40)).map((t) => t[5]));
  const cells = new Set<string>(), cell = (gap * 0.3) / 111;
  for (const [name, lat, lon, v, night, country] of near) {
    const land = countryAt(lat, lon);
    if (land ? !lands.has(land) : !codes.has(country)) continue;
    const on = found.find((t) => t.road !== undefined && haversineKm(pt(t), [lat, lon]) < 5);
    if (on) { on.v = Math.max(on.v, v); on.night ||= !!night; continue; }
    const c = `${Math.round(lat / cell)},${Math.round((lon * Math.cos((lat * Math.PI) / 180)) / cell)}`; // the list has the best ones first
    if (cells.has(c)) continue;
    const p = named(name, lat, lon);
    if (!p) continue;
    cells.add(c);
    found.push({ ...p, v, night: !!night, country });
    if (found.length >= MOST_TOWNS) break;
  }
  const at = (p: Place) => km(a, p) ** 2 - km(p, b) ** 2;
  return found.filter((t) => t.road === undefined || !countryAt(t.lat, t.lon) || lands.has(countryAt(t.lat, t.lon))).sort((x, y) => at(x) - at(y));
}

/** The towns that are worth the most together, within `budget` km of road. `ratio`: road km for every km in a straight line. */
function choose(a: Place, b: Place, ratio: number, budget: number, gap: number, towns: Town[]): Town[] {
  const all: Town[] = [{ ...a, v: 0, night: false }, ...towns, { ...b, v: 0, night: false }], last = all.length - 1, n = Math.floor(budget / STEP) + 1;
  // Two places that follow each other on a scenic road. The ride can start or end on one too.
  const onRoad = (p: Town, road: number, n: number) => (p.road !== undefined ? p.road === road && Math.abs(p.n! - n) === 1 : p === all[0] || p === all[last] ? [n - 1, n + 1].some((k) => { const t = ROADS[road].towns[k]; return t && haversineKm(pt(p), [t[1], t[2]]) < 5; }) : false);
  const best = all.map(() => new Float64Array(n).fill(-1)), prev = all.map(() => new Int16Array(n).fill(-1));
  best[0][0] = 0;
  const steps = (i: number, j: number) => Math.ceil((km(all[i], all[j]) * ratio) / STEP);
  for (let j = 1; j <= last; j++) for (let i = 0; i < j; i++) {
    const d = km(all[i], all[j]), s = steps(i, j), along = all[j].road !== undefined ? onRoad(all[i], all[j].road!, all[j].n!) : all[i].road !== undefined && onRoad(all[j], all[i].road!, all[i].n!);
    if (s >= n || (j < last && !along && d < gap * 0.3)) continue;
    const gain = all[j].v * Math.min(1, d / gap) + (along ? (SCENIC * d) / gap : 0), from = best[i], to = best[j];
    for (let k = 0; k + s < n; k++) if (from[k] >= 0 && from[k] + gain > to[k + s]) { to[k + s] = from[k] + gain; prev[j][k + s] = i; }
  }
  // A longer road has to be worth it.
  let k = -1, top = -Infinity;
  best[last].forEach((x, i) => { const y = x - ((i * STEP) / gap) * COST; if (x >= 0 && y > top) { top = y; k = i; } });
  const out: Town[] = [];
  for (let j = last; j > 0 && k >= 0;) {
    const i = prev[j][k];
    if (j < last) out.unshift(all[j]);
    k -= steps(i, j);
    j = i;
  }
  return out;
}

/** The point at `at` km along a line. */
function pointAt(line: Pt[], cum: number[], at: number): Pt {
  const i = Math.max(1, cum.findIndex((c) => c >= at)), t = Math.min(1, Math.max(0, (at - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)));
  return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t];
}
/** The km ridden into a town and out again on the same road. */
function spurKm(line: Pt[], cum: number[], at: number): number {
  let s = 0;
  while (at - s - 0.5 > 0 && at + s + 0.5 < cum[cum.length - 1] && haversineKm(pointAt(line, cum, at - s - 0.5), pointAt(line, cum, at + s + 0.5)) < 0.5) s += 0.5;
  return 2 * s;
}

/**
 * The scenic road for a ride, or null when the direct one is as good. `route` gives the real road through places; `fits`: whether a road
 * can be ridden in the days there are. The rider's own places on the way all stay, in their order. `months`: when it is ridden, empty without dates.
 */
export async function scenicRoad(ride: { from: Place; to: Place; via: Place[] }, direct: Road, pace: "own" | "leisurely", limit: number, route: (points: Place[]) => Promise<Road>, fits: (r: Road) => boolean, months: number[] = []): Promise<Scenic | null> {
  const rule = RULES[pace], fixed = [ride.from, ...ride.via, ride.to], crow = fixed.slice(1).reduce((a, p, i) => a + km(fixed[i], p), 0);
  const ratio = Math.max(direct.route_km / (crow || 1), 1.25), gap = Math.max(rule.gap, direct.route_km / MOST_STOPS), top = direct.route_km * rule.most;
  const banned: Place[] = [];
  let share = FIRST;
  for (let tries = 0; tries < TRIES; tries++) {
    const parts = fixed.slice(1).map((b, i) => {
      const a = fixed[i], budget = ((km(a, b) * direct.route_km) / (crow || 1)) * rule.most * share;
      return km(a, b) < 2 * ENDS_KM ? [] : choose(a, b, ratio, budget, gap, around(a, b, ratio, budget, gap, direct.line, banned, months));
    });
    const towns = parts.flat();
    if (!towns.length) return null;
    // Only towns the direct road goes through anyway.
    if (towns.every((t) => direct.line.some((p) => Math.abs(p[0] - t.lat) < 0.03 && haversineKm(p, pt(t)) < 2))) return null;
    const via = parts.flatMap((ts, i) => [...ts.map((t): Place => ({ name: t.name, lat: t.lat, lon: t.lon, scenic: true })), ...(ride.via[i] ? [ride.via[i]] : [])]);
    const road = await route([ride.from, ...via, ride.to]), cum = cumulative(road.line), scale = road.route_km / (cum[cum.length - 1] || 1);
    const at = via.map((p) => nearestKm(road.line, cum, p) * scale), own = via.map((p) => !p.scenic);
    let bad = via.filter((p, i) => !own[i] && spurKm(road.line, cum, at[i] / scale) * scale > limit * SPUR);
    const far = (list: Place[]) => list.reduce((a, p) => { const d = (q: Place) => Math.min(...direct.line.map((x) => haversineKm(x, pt(q)))); return d(p) > d(a) ? p : a; });
    const mine = via.filter((p) => p.scenic);
    if (!bad.length && road.sea && !direct.sea) bad = [far(mine)];
    const through = (r: Road, spot: Pt) => r.line.some((p) => haversineKm(p, spot) < CLOSED_KM);
    const shut = [...CLOSED, ...ROADS.flatMap((r) => (r.shut && !isOpen(r, months) ? r.shut : []))].filter((spot) => through(road, spot) && !through(direct, spot));
    if (!bad.length && shut.length) bad = shut.map((spot) => mine.reduce((a, p) => (haversineKm(pt(p), spot) < haversineKm(pt(a), spot) ? p : a)));
    if (!bad.length && gravelKm(road.surface) > gravelKm(direct.surface) + GRAVEL_KM) {
      // Of the two towns with gravel between them, the one that is worth less.
      const worth = (p?: Place) => { const t = p?.scenic && towns.find((x) => x.lat === p.lat && x.lon === p.lon); return t ? t.v + (t.road === undefined ? 0 : 1) : Infinity; };
      const rough = (from: number, to: number) => (road.surface?.gravel ?? []).reduce((a, [x, y, g]) => a + (Math.max(0, Math.min(y, to) - Math.max(x, from)) * g) / (y - x || 1), 0);
      const legs = [0, ...at, road.route_km].slice(1).map((to, i) => ({ g: rough([0, ...at][i], to), town: worth(via[i - 1]) < worth(via[i]) ? via[i - 1] : via[i] ?? via[i - 1] })).filter((l) => l.town?.scenic);
      const least = Math.min(GRAVEL_KM, Math.max(0, ...legs.map((l) => l.g)));
      bad = [...new Set(legs.filter((l) => l.g >= least).map((l) => l.town))];
      if (!bad.length) return null;
    }
    if (bad.length) { banned.push(...bad); continue; }
    if (road.route_km > top || !fits(road)) { share *= Math.min(0.95, (0.99 * top) / road.route_km); continue; }
    return { via, road, more: Math.max(0, road.route_km - direct.route_km) };
  }
  return null;
}

/** Well-known towns right on a road where the rider can sleep, for the choice of nights; with `more` the towns of the scenic roads too, worth nothing extra. `km` is along the line, as in lib/fuel.ts townsNear. */
export function knownNights(line: Pt[], more = false): (TownOption & { v: number })[] {
  const lats = line.map((p) => p[0]), lons = line.map((p) => p[1]), least = (xs: number[]) => xs.reduce((a, x) => Math.min(a, x)), most = (xs: number[]) => xs.reduce((a, x) => Math.max(a, x));
  const [s, n, w, e] = [least(lats) - 0.05, most(lats) + 0.05, least(lons) - 0.05, most(lons) + 0.05], cum = cumulative(line);
  const others = more ? ROADS.flatMap((r) => r.towns).filter((t, i, all) => t[3] !== 0 && all.findIndex((x) => x[0] === t[0]) === i && !KNOWN.some((k) => k[4] && Math.abs(k[1] - t[1]) < 0.05 && haversineKm([k[1], k[2]], [t[1], t[2]]) < 5)) : [];
  return [...KNOWN, ...others.map(([name, lat, lon]) => [name, lat, lon, 0, 1] as const)].flatMap(([name, lat, lon, v, night]) => {
    if (!night || lat < s || lat > n || lon < w || lon > e) return [];
    const p = named(name, lat, lon), beside = p ? Math.min(...line.map((x) => haversineKm(x, pt(p)))) : Infinity;
    if (beside > NIGHT_KM) return [];
    return [{ ...p!, km: Math.round(nearestKm(line, cum, p!)), fuel: true, big: true, v, ...(beside > 0.7 ? { off: Math.round(2 * beside) } : {}) }];
  });
}

/** A place on the way that is slept in isn't on the way any more. */
export const sleptIn = (v: Place, towns: Place[]) => !!v.scenic && towns.some((t) => samePlace(t, v) || km(t, v) < 3);
