import raw from "@/data/africa-countries.json";
import { haversineKm } from "./geo";

/**
 * Border crossings on a day's route (Jesse, Dec 22): in Africa a border day gets 100 km less than the daily limit, for time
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
 * Short stretches (under 2 km) in another country are ignored, as outlines are only accurate to a few hundred
 * metres, except where the day starts or ends (a town just over the border, like Maseru).
 */
export function borderCountries(line: [number, number][] | undefined | null): string[] | null {
  if (!line || line.length < 2) return null;
  const runs: { c: string | null; km: number; edge: boolean }[] = [];
  let carry = 1; // sample about every 1 km
  const add = (c: string | null, km: number, edge = false) => {
    const last = runs[runs.length - 1];
    if (last && last.c === c) { last.km += km; last.edge ||= edge; } else runs.push({ c, km, edge });
  };
  add(countryAt(line[0][0], line[0][1]), 0, true);
  for (let i = 1; i < line.length; i++) {
    const d = haversineKm(line[i - 1], line[i]);
    carry += d;
    if (carry >= 1 || i === line.length - 1) { add(countryAt(line[i][0], line[i][1]), carry, i === line.length - 1); carry = 0; }
  }
  const kept = runs.filter((r) => !!r.c && (r.km >= 2 || (r.edge && r.km >= 0.5)));
  const seq: string[] = [];
  for (const r of kept) if (seq[seq.length - 1] !== r.c) seq.push(r.c!);
  // 100 km off once however many crossings (Jesse, Dec 22); list each country once for the note, home country first.
  return seq.length >= 2 ? [...new Set(seq)] : null;
}
