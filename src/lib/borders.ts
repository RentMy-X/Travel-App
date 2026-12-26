import raw from "@/data/africa-countries.json";
import { haversineKm } from "./geo";
import { slowCountry } from "./limits";

/**
 * Border crossings on a day's route (Jesse, Dec 22): in Africa a border day has a lower daily limit (borderDayKm in limits.ts), for time
 * lost at the border post. Country outlines: Natural Earth 1:10m admin-0, Africa only, simplified to ~300 m
 * (src/data/africa-countries.json, public domain). Works offline from the saved route line.
 */
type Country = { code: string; name: string; polys: number[][][][] };
const COUNTRIES = (raw as Country[]).map((c) => {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const p of c.polys) for (const [x, y] of p[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return { ...c, box: [w, s, e, n] as const };
});

function inRing(ring: number[][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** How far (km) a point lies inside a country's outline: the distance to its nearest border line. */
function depthKm(name: string, lat: number, lon: number): number {
  const c = COUNTRIES.find((x) => x.name === name);
  if (!c) return 0;
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180), ky = 110.57;
  let best = Infinity;
  for (const p of c.polys) {
    const ring = p[0];
    for (let i = 1; i < ring.length; i++) {
      const ax = (ring[i - 1][0] - lon) * kx, ay = (ring[i - 1][1] - lat) * ky;
      const bx = (ring[i][0] - lon) * kx, by = (ring[i][1] - lat) * ky;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}

/** The African country a point lies in, or null (sea, or outside Africa). */
export function countryAt(lat: number, lon: number): string | null {
  for (const c of COUNTRIES) {
    const [w, s, e, n] = c.box;
    if (lon < w || lon > e || lat < s || lat > n) continue;
    for (const p of c.polys) if (inRing(p[0], lon, lat) && !p.slice(1).some((h) => inRing(h, lon, lat))) return c.name;
  }
  return null;
}

/**
 * The countries a route passes through, in order, when it crosses at least one border; otherwise null.
 * Only a real crossing counts (Jesse, Dec 23: not a road that runs along the border). Outlines are only accurate
 * to a few hundred metres, so a stretch in another country counts only if the road gets at least 3 km inside it,
 * or the day starts or ends at least 1 km inside it (a town just over the border, like Maseru).
 */
export function borderCountries(line: [number, number][] | undefined | null): string[] | null {
  const seq = countryRuns(line).map((r) => r.c);
  // Counted once however many crossings (Jesse, Dec 22); list each country once for the note, home country first.
  return seq.length >= 2 ? [...new Set(seq)] : null;
}

/** The border crossings of a day in riding order, for the day's list (Jesse, Dec 26): from, to, and about how far from the start. */
export type Crossing = { from: string; to: string; km: number };
export function crossings(fuel: { line?: [number, number][]; route_km: number } | null | undefined): Crossing[] {
  const line = fuel?.line, runs = countryRuns(line);
  if (!fuel || !line || runs.length < 2) return [];
  let total = 0;
  for (let i = 1; i < line.length; i++) total += haversineKm(line[i - 1], line[i]);
  return runs.slice(1).map((r, i) => ({ from: runs[i].c, to: r.c, km: Math.round((r.at * fuel.route_km) / (total || 1)) }));
}

/** The parts of a route (km along the line, [from, to]) in countries where fuel stops are planned closer together (closerKm in limits.ts). */
export function closerParts(line: [number, number][] | undefined | null): [number, number][] {
  const runs = countryRuns(line);
  return runs.flatMap((r, i) => (slowCountry(r.c) ? [[r.at, runs[i + 1]?.at ?? Infinity] as [number, number]] : []));
}

/** The countries a route really goes through, in order, with how far along the line (km) each begins. */
function countryRuns(line: [number, number][] | undefined | null): { c: string; at: number }[] {
  if (!line || line.length < 2) return [];
  const runs: { c: string | null; at: number; edge: boolean; depth: number; endDepth: number }[] = [];
  let carry = 1, at = 0; // sample about every 1 km
  const home = countryAt(line[0][0], line[0][1]);
  const add = (c: string | null, pt: [number, number], edge = false) => {
    // Depth only matters away from the home country (and is costly), so it is measured only there.
    const d = c && c !== home ? depthKm(c, pt[0], pt[1]) : 99;
    const last = runs[runs.length - 1];
    if (last && last.c === c) { last.depth = Math.max(last.depth, d); if (edge) { last.edge = true; last.endDepth = d; } }
    else runs.push({ c, at, edge, depth: d, endDepth: edge ? d : 0 });
  };
  add(home, line[0], true);
  for (let i = 1; i < line.length; i++) {
    const d = haversineKm(line[i - 1], line[i]);
    carry += d;
    at += d;
    if (carry >= 1 || i === line.length - 1) { add(countryAt(line[i][0], line[i][1]), line[i], i === line.length - 1); carry = 0; }
  }
  const kept = runs.filter((r) => !!r.c && (r.c === home || r.depth >= 3 || (r.edge && r.endDepth >= 1)));
  const out: { c: string; at: number }[] = [];
  for (const r of kept) if (out[out.length - 1]?.c !== r.c) out.push({ c: r.c!, at: r.at });
  return out;
}

/** Where a route goes from one country into another (sampled about every 1 km; raw, use with borderCountries). */
export function borderCrossingPoints(line: [number, number][] | undefined | null): [number, number][] {
  const out: [number, number][] = [];
  if (!line || line.length < 2) return out;
  let prev = countryAt(line[0][0], line[0][1]);
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    carry += haversineKm(line[i - 1], line[i]);
    if (carry < 1 && i !== line.length - 1) continue;
    carry = 0;
    const c = countryAt(line[i][0], line[i][1]);
    if (c && prev && c !== prev) out.push(line[i]);
    if (c) prev = c;
  }
  return out;
}

/** True when the shorter road crosses a border somewhere the usual road doesn't (another, often smaller, post). */
export function crossesElsewhere(short: [number, number][], usual: [number, number][]): boolean {
  if (!borderCountries(short)) return false;
  if (!borderCountries(usual)) return true;
  const a = borderCrossingPoints(short), b = borderCrossingPoints(usual);
  return a.some((p) => !b.some((q) => haversineKm(p, q) <= 10));
}
