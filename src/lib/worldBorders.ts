import raw from "@/data/world-countries.json";
import { countryAt } from "./borders";

/**
 * Borders anywhere in the world, only for the packing list: passport and vehicle papers (Jesse, Dec 30). Planning a day keeps to the African
 * borders in borders.ts, because only there a border costs riding time. Outlines outside Africa: Natural Earth 1:10m admin-0 by sovereign
 * state, public domain, simplified to about 900 m, without small islands.
 */
type Box = [number, number, number, number];
type Part = { name: string; box: Box; rings: number[][][] };
const PARTS: Part[] = (raw as { name: string; polys: number[][][][] }[]).flatMap((c) => c.polys.map((rings) => {
  const box: Box = [180, 90, -180, -90];
  for (const [x, y] of rings[0]) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
  return { name: c.name, box, rings };
}));

const inRing = (ring: number[][], x: number, y: number) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/** The country a point lies in, anywhere, or null at sea. */
export function landAt(lat: number, lon: number): string | null {
  for (const p of PARTS) {
    if (lon < p.box[0] || lat < p.box[1] || lon > p.box[2] || lat > p.box[3]) continue;
    if (inRing(p.rings[0], lon, lat) && !p.rings.slice(1).some((h) => inRing(h, lon, lat))) return p.name;
  }
  return countryAt(lat, lon);
}

/** The country of a town. A harbour town can lie just off the simplified coast, so then the nearest land within about 6 km counts. */
export function landNear(lat: number, lon: number): string | null {
  const at = landAt(lat, lon);
  if (at) return at;
  for (const km of [1.5, 3, 6]) for (let a = 0; a < 8; a++) {
    const c = landAt(lat + (km / 111) * Math.cos((a * Math.PI) / 4), lon + (km / 111 / Math.max(0.2, Math.cos((lat * Math.PI) / 180))) * Math.sin((a * Math.PI) / 4));
    if (c) return c;
  }
  return null;
}

/** The country of a point that is clearly inside it. Null within about 1.5 km of a border, where the outlines aren't exact enough. */
function clearlyIn(lat: number, lon: number): string | null {
  const c = landAt(lat, lon), dy = 1.5 / 111, dx = dy / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  if (!c) return null;
  return [[dy, 0], [-dy, 0], [0, dx], [0, -dx]].every(([a, b]) => { const n = landAt(lat + a, lon + b); return !n || n === c; }) ? c : null;
}

/** The road goes clearly into more than one country. Looked at about every 2 km. */
export function roadCrosses(line: [number, number][]): boolean {
  let first: string | null = null, last: [number, number] | null = null;
  for (const [k, p] of line.entries()) {
    if (last && k < line.length - 1 && Math.abs(p[0] - last[0]) < 0.018 && Math.abs(p[1] - last[1]) < 0.018) continue;
    last = p;
    const c = clearlyIn(p[0], p[1]);
    if (!c) continue;
    if (first && c !== first) return true;
    first = c;
  }
  return false;
}
