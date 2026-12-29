import raw from "@/data/fast-countries.json";
import { countryAt } from "./borders";
import { haversineKm } from "./geo";
import { gravelKm, unknownKm, type Surface } from "./gravel";
import type { Level } from "./levels";
import { slowCountry } from "./limits";

/**
 * Riding hours (Jesse, Dec 26: at most 6 a day, without stops and borders; "one's body also has limitations"). The map service's own
 * time is worked out from speed limits, not from traffic: it gives about 6 hours for Makambako to Rumphi, where Google says 10 h 33. So it
 * only counts in countries with fast roads, and there up to FAST_KMH. Everywhere else in the world a road is never ridden faster than SLOW_KMH on average;
 * unknown counts as slow. Google's times for four roads in Tanzania and Malawi came to 39 to 56 km/h.
 *
 * Fast countries: the five with the easy borders in Africa (limits.ts), and those in src/data/fast-countries.json: most of the EU,
 * Britain, Norway, Switzerland, Iceland, the USA, Canada, Australia, New Zealand, Japan and South Korea (Natural Earth 1:50m, public domain).
 */
export const SLOW_KMH = 50;
/**
 * Twisty road is slower still (Jesse, Dec 27: Chiang Mai to Mae Hong Son, half of it twisty, takes 6 hours for 223 km). Since Dec 29 in the
 * fast countries too: the map service's time leaves the bends out, and gave 1.6 hours for 146 km of Highway 1 that takes about 3. A twisty day
 * also has a lower km limit (limits.ts twistyCut). They don't add up: the stricter of the km and the hours counts (trips.ts dayLimits).
 */
export const TWISTY_KMH = 30;
/** Gravel, in every country, by the rider's level (Jesse, Dec 27), and road with an unknown surface, which counts as gravel. The rider isn't told about the speeds. */
export const GRAVEL_KMH: Record<Level, number> = { beginner: 30, intermediate: 40, experienced: 50 };
/**
 * In the fast countries too, a road never counts faster than this on average. The map service's own time is about the speed limit: it gave
 * Linden to Musina 523 km in 4½ hours, 116 km/h (Jesse, Dec 27). Also used for days planned before its time was kept (`ride_min`).
 */
export const FAST_KMH = 90;

const FAST = (raw as { name: string; polys: number[][][][] }[]).flatMap((c) => c.polys.map((p) => {
  const xs = p[0].map((q) => q[0]), ys = p[0].map((q) => q[1]);
  return { p, w: xs.reduce((a, b) => Math.min(a, b)), e: xs.reduce((a, b) => Math.max(a, b)), s: ys.reduce((a, b) => Math.min(a, b)), n: ys.reduce((a, b) => Math.max(a, b)) };
}));
function inside(ring: number[][], x: number, y: number): boolean {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
}
/** A country with fast roads. */
export function fastAt(lat: number, lon: number): boolean {
  const c = countryAt(lat, lon);
  if (c) return !slowCountry(c);
  return FAST.some((f) => lon >= f.w && lon <= f.e && lat >= f.s && lat <= f.n && inside(f.p[0], lon, lat) && !f.p.slice(1).some((h) => inside(h, lon, lat)));
}
/** The outlines are rough, so a road along the coast can lie just outside its country: look a few km around it too. */
export const fastNear = ([lat, lon]: [number, number]) => fastAt(lat, lon) || (!countryAt(lat, lon) && [[0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]].some(([a, b]) => fastAt(lat + a, lon + b)));

export type Clock = {
  /** Riding hours for the whole road. */
  total: number;
  /** Riding hours up to this many km from the start. */
  at: (km: number) => number;
  /** How far (km from the start) the rider gets from `fromKm` in this many hours, at most to the end. */
  reach: (fromKm: number, hours: number) => number;
};
type Road = { line: [number, number][]; route_km: number; ride_min?: number; tar_kmh?: number | null; twisty_km?: number; twisty_at?: [number, number][]; surface?: Surface | null };

const flags = new WeakMap<[number, number][], { km: number[]; fast: boolean[] }>();
/** Pieces of about 5 km, and whether each is in a country with fast roads. */
function pieces(line: [number, number][]) {
  let r = flags.get(line);
  if (!r) {
    r = { km: [], fast: [] };
    let since = 0;
    for (let i = 1; i < line.length; i++) {
      since += haversineKm(line[i - 1], line[i]);
      if (since < 5 && i < line.length - 1) continue;
      r.km.push(since);
      r.fast.push(fastNear(line[i]));
      since = 0;
    }
    flags.set(line, r);
  }
  return r;
}

/** The twisty share of each km of a road: exact for the longer parts, the rest of the twisty km spread over the other road. */
function twistyShare({ route_km, twisty_km = 0, twisty_at = [] }: Road): (km: number) => number {
  const parts = twisty_at.reduce((a, [x, y]) => a + y - x, 0);
  const on = parts ? Math.min(1, twisty_km / parts) : 0, off = Math.min(1, Math.max(0, twisty_km - parts) / Math.max(1, route_km - parts));
  return (km) => (twisty_at.some(([x, y]) => km >= x && km <= y) ? on : off);
}

/** Twisty km between two points of a road, in km from the start. */
export function twistyKm(road: Omit<Road, "line">, from: number, to: number): number {
  const share = twistyShare({ ...road, line: [] }), step = 2;
  let sum = 0;
  for (let k = from; k < to; k += step) { const d = Math.min(step, to - k); sum += share(k + d / 2) * d; }
  return sum;
}

/** The share of a piece of road, from and to in km, that counts as gravel. */
function gravelShare(s: Surface | null | undefined): (from: number, to: number) => number {
  const parts = s ? [...s.gravel, ...s.unknown] : [];
  return (from, to) => Math.min(1, parts.reduce((a, [x, y, km]) => a + (Math.max(0, Math.min(to, y) - Math.max(from, x)) * km) / (y - x), 0) / (to - from || 1));
}

/** `level`: the one the trip is planned for (lib/trips.ts, ridingLevels). */
export function rideClock(road: Road, level: Level): Clock {
  const { km, fast } = pieces(road.line);
  const scale = road.route_km / (km.reduce((a, b) => a + b, 0) || 1);
  const usual = road.route_km / (minutesOf(road) / 60), tar = tarOf(road), slow = Math.min(SLOW_KMH, tar), bends = Math.min(TWISTY_KMH, usual), twisty = twistyShare(road);
  const gravel = Math.min(GRAVEL_KMH[level], usual), rough = gravelShare(road.surface);
  // In the fast countries: bends at TWISTY_KMH and the rest at up to FAST_KMH, but the whole road never quicker than by the map service's own time.
  const bendy = Math.min(road.twisty_km ?? 0, road.route_km), rest = road.route_km - bendy;
  const all = Math.max(road.route_km / tar, rest / FAST_KMH + bendy / bends), open = rest > 0.5 ? rest / (all - bendy / bends) : tar;
  const cumKm = [0], cumH = [0];
  km.forEach((d, i) => {
    const s = twisty(cumKm[i] + (d * scale) / 2), g = rough(cumKm[i], cumKm[i] + d * scale);
    const other = fast[i] ? open : slow;
    cumKm.push(cumKm[i] + d * scale);
    cumH.push(cumH[i] + d * scale * (s / bends + (1 - s) * (g / Math.min(gravel, other) + (1 - g) / other)));
  });
  const between = (xs: number[], ys: number[], x: number) => {
    if (x <= 0) return 0;
    const i = xs.findIndex((v) => v >= x);
    if (i < 0) return ys[ys.length - 1];
    return i ? ys[i - 1] + ((x - xs[i - 1]) / (xs[i] - xs[i - 1] || 1)) * (ys[i] - ys[i - 1]) : 0;
  };
  const at = (k: number) => between(cumKm, cumH, k);
  return { total: cumH[cumH.length - 1], at, reach: (from, hours) => between(cumH, cumKm, at(from) + hours) };
}

/** Riding minutes for a road in a fast country: the map service's, but never faster than FAST_KMH. Without the bends, which rideClock adds. */
export const minutesOf = (r: { route_km: number; ride_min?: number }) => Math.max(r.ride_min ?? 0, (r.route_km / FAST_KMH) * 60) || 1;

/** Km an hour on the tar of a road: on our own road (lib/finder.ts) slower through towns, else the map service's average. */
const tarOf = (r: { route_km: number; ride_min?: number; tar_kmh?: number | null }) => (r.tar_kmh ? Math.min(r.tar_kmh, FAST_KMH) : r.route_km / (minutesOf(r) / 60));
/** The same for several roads as one. Undefined when none of them is our own. */
export function joinTar(parts: Pick<Road, "route_km" | "ride_min" | "tar_kmh" | "surface">[]): number | undefined {
  if (!parts.some((p) => p.tar_kmh)) return undefined;
  const km = parts.map((p) => Math.max(0, p.route_km - gravelKm(p.surface) - unknownKm(p.surface)));
  return km.reduce((a, b) => a + b, 0) / parts.reduce((a, p, i) => a + km[i] / tarOf(p), 0) || undefined;
}
