import { open } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { inflate } from "node:zlib";

/**
 * data/roads.bin: the roads of Africa south of the equator, made by scripts/roads/build.py out of Overture Maps (OpenStreetMap data).
 * One block per degree of longitude and latitude, with the roads that start there. A road runs from junction to junction and has one surface.
 */
type Tiles = { q: number; at: number; tiles: Record<string, [number, number]> };
const FILE = join(process.cwd(), "data", "roads.bin");
const unpack = promisify(inflate);
let head: Promise<Tiles> | null = null;

async function read(at: number, n: number): Promise<Buffer> {
  const f = await open(FILE, "r");
  try { return (await f.read(Buffer.alloc(n), 0, n, at)).buffer; } finally { await f.close(); }
}
const header = () => (head ??= (async () => {
  const n = (await read(0, 4)).readUInt32LE(0);
  return { ...(JSON.parse((await read(4, n)).toString()) as Omit<Tiles, "at">), at: n + 4 };
})().catch((e) => { head = null; throw e; }));

/** The surface of a road: tar, gravel, unknown. */
export const TAR = 0, GRAVEL = 1, UNKNOWN = 2;
/** A road's number in the file: its surface, its class (0 motorway, 1 trunk, 2 primary, 3 secondary, 4 tertiary, 5 unclassified, 6 track) whether it lies in a national park, and whether it goes over a border. */
export const kindOf = (n: number) => ({ surface: n % 3, cls: Math.floor((n % 24) / 3), park: n % 48 >= 24, border: n >= 48 });

/** Roads of one kind: road i has count[i] points, one after the other in lat and lon, and is km[i] long. */
export type Roads = { kind: number; count: number[]; km: Float64Array; lat: Float64Array; lon: Float64Array };

/** The roads that start in one square degree, named by its south-west corner: "18,-34". */
export async function tileRoads(key: string): Promise<Roads[]> {
  const h = await header(), t = h.tiles[key];
  if (!t) return [];
  const b = await unpack(await read(h.at + t[0], t[1]));
  let i = 0;
  const next = () => { let v = 0, s = 1, c: number; do { c = b[i++]; v += (c & 127) * s; s *= 128; } while (c > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
  const out: Roads[] = [];
  while (i < b.length) {
    const kind = next(), count = Array.from({ length: next() }, next), n = count.reduce((a, c) => a + c, 0);
    const km = Float64Array.from(count, () => next() / 100);
    const axis = () => { const o = new Float64Array(n); for (let k = 0, v = 0; k < n; k++) { v += next(); o[k] = Math.round(v) * h.q; } return o; };
    const lon = axis(), lat = axis();
    out.push({ kind, count, km, lat, lon });
  }
  return out;
}
