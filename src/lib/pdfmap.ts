import { geoapifyKey, gTileUrl } from "./geoapify";

/** Small static maps for the trip PDF: OpenStreetMap tiles under the route line. Tiles that fail are left blank. */

export type MapTile = { src: Buffer; x: number; y: number; size: number };
export type StaticMap = { tiles: MapTile[]; project: (lat: number, lon: number) => [number, number] };

const TILE = 256;
const lonX = (lon: number, z: number) => ((lon + 180) / 360) * TILE * 2 ** z;
const latY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z;
};

const cache = new Map<string, Promise<Buffer | null>>();
let active = 0;
const queue: (() => void)[] = [];
async function limited<T>(f: () => Promise<T>): Promise<T> {
  if (active >= 6) await new Promise<void>((r) => queue.push(r));
  active++;
  try { return await f(); } finally { active--; queue.shift()?.(); }
}

function tile(z: number, x: number, y: number): Promise<Buffer | null> {
  const n = 2 ** z;
  const key = `${z}/${((x % n) + n) % n}/${y}`;
  if (!cache.has(key)) {
    cache.set(key, limited(async () => {
      try {
        const [tz, tx, ty] = key.split("/").map(Number);
        const r = await fetch(geoapifyKey() ? gTileUrl(tz, tx, ty) : `https://tile.openstreetmap.org/${key}.png`, {
          headers: { "User-Agent": "travel-planner-app/1.0 (personal trip planner)" },
          signal: AbortSignal.timeout(8000),
        });
        return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
      } catch {
        return null;
      }
    }));
  }
  return cache.get(key)!;
}

/**
 * A map of `w` × `h` points showing every point in `pts` ([lat, lon]).
 * Tiles are drawn at about 1.5 pixels per point so labels stay readable when small.
 */
export async function staticMap(pts: [number, number][], w: number, h: number, withTiles = true): Promise<StaticMap> {
  const scale = 1.5;
  const W = w * scale, H = h * scale;
  const lats = pts.map((p) => p[0]), lons = pts.map((p) => p[1]);
  const [s, n, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  let z = 13;
  while (z > 3 && (lonX(east, z) - lonX(west, z) > W * 0.85 || latY(s, z) - latY(n, z) > H * 0.85)) z--;
  const cx = (lonX(west, z) + lonX(east, z)) / 2, cy = (latY(n, z) + latY(s, z)) / 2;
  const left = cx - W / 2, top = cy - H / 2;
  const tiles: MapTile[] = [];
  const jobs: Promise<void>[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + W) / TILE); tx++)
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + H) / TILE); ty++) {
      if (!withTiles || ty < 0 || ty >= 2 ** z) continue;
      jobs.push(tile(z, tx, ty).then((b) => {
        if (b) tiles.push({ src: b, x: (tx * TILE - left) / scale, y: (ty * TILE - top) / scale, size: TILE / scale });
      }));
    }
  await Promise.all(jobs);
  return { tiles, project: (lat, lon) => [(lonX(lon, z) - left) / scale, (latY(lat, z) - top) / scale] };
}
