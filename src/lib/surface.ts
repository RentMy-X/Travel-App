import { open } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { inflate } from "node:zlib";
import { cityOf } from "./cities";
import { haversineKm } from "./geo";
import { fixSig, inArea, touches, SURFACE_V, type Fix, type Part, type Surface } from "./gravel";

/**
 * Where a road is gravel, and where nobody recorded what it is (Jesse, Dec 27: the app shows both and never asks for a share of gravel).
 * From data/surface.bin, made by scripts/surface/build.py out of Overture Maps (OpenStreetMap data): Africa south of the equator.
 * Geoapify's own surface isn't used, because it very likely calls a road without a recorded surface tar.
 */
type Pt = [number, number];
type Tiles = { q: number; at: number; tiles: Record<string, [number, number]> };
const FILE = join(process.cwd(), "data", "surface.bin");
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

/** Metres between points of the route that are looked up, and how far off a road may be to count as the same one. */
const STEP = 100, NEAR = 35;
/** Tar, gravel, unknown; none: no road in the data there; skip: at sea. */
const TAR = 0, GRAVEL = 1, UNKNOWN = 2, NONE = 3, SKIP = 4;
const M = 111_200;
/** Squares of about 500 m, to find the roads near a point quickly. */
const CELL = 0.005;
const cell = (lat: number, lon: number) => Math.floor(lat / CELL) * 100_000 + Math.floor(lon / CELL);

/** The roads of one tile that come near the route, as straight pieces: [lat, lon, lat, lon, kind], by square. */
async function addTile(key: string, want: Set<number>, into: Map<number, number[]>) {
  const h = await header(), t = h.tiles[key];
  if (!t) return;
  const b = await unpack(await read(h.at + t[0], t[1]));
  let i = 0;
  const next = () => { let v = 0, s = 1, c: number; do { c = b[i++]; v += (c & 127) * s; s *= 128; } while (c > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
  for (let kind = TAR; kind <= UNKNOWN; kind++) {
    const counts = Array.from({ length: next() }, next), n = counts.reduce((a, c) => a + c, 0);
    const axis = () => { const o = new Float64Array(n); for (let k = 0, v = 0; k < n; k++) { v += next(); o[k] = v * h.q; } return o; };
    if (!n) continue;
    const lon = axis(), lat = axis();
    let p = 0;
    for (const c of counts) {
      for (let k = p + 1; k < p + c; k++) {
        const w = Math.floor(Math.min(lon[k - 1], lon[k]) / CELL), e = Math.floor(Math.max(lon[k - 1], lon[k]) / CELL);
        const so = Math.floor(Math.min(lat[k - 1], lat[k]) / CELL), no = Math.floor(Math.max(lat[k - 1], lat[k]) / CELL);
        for (let y = so; y <= no; y++) for (let x = w; x <= e; x++) {
          const id = y * 100_000 + x;
          if (!want.has(id)) continue;
          let l = into.get(id);
          if (!l) into.set(id, (l = []));
          l.push(lat[k - 1], lon[k - 1], lat[k], lon[k], kind);
        }
      }
      p += c;
    }
  }
}

/** Points along the line, one every STEP metres, and the direction of the road there. */
function walk(line: Pt[]): { pts: Pt[]; dir: Pt[]; km: number } {
  const pts: Pt[] = [], dir: Pt[] = [];
  let km = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], d = haversineKm(a, b);
    if (!d) continue;
    const cos = Math.cos((a[0] * Math.PI) / 180), dy = b[0] - a[0], dx = (b[1] - a[1]) * cos, len = Math.hypot(dx, dy) || 1;
    for (let n = pts.length; (n * STEP) / 1000 <= km + d; n++) {
      const t = ((n * STEP) / 1000 - km) / d;
      pts.push([a[0] + dy * t, a[1] + (b[1] - a[1]) * t]);
      dir.push([dy / len, dx / len]);
    }
    km += d;
  }
  return { pts, dir, km };
}

/** The kind of road at a point. A side road is as near at a junction, so a road that runs the same way is preferred. */
function kindAt([lat, lon]: Pt, [dy, dx]: Pt, near: number[] | undefined, within = NEAR): number {
  let best = Infinity, kind = NONE;
  if (!near) return kind;
  const cos = Math.cos((lat * Math.PI) / 180) * M;
  for (let i = 0; i < near.length; i += 5) {
    const ax = (near[i + 1] - lon) * cos, ay = (near[i] - lat) * M, bx = (near[i + 3] - lon) * cos, by = (near[i + 2] - lat) * M;
    const x = bx - ax, y = by - ay, len = Math.hypot(x, y);
    const t = len ? Math.max(0, Math.min(1, -(ax * x + ay * y) / (len * len))) : 0, d = Math.hypot(ax + t * x, ay + t * y);
    if (d > within) continue;
    const score = d + (len ? Math.abs(x * dy - y * dx) / len : 0) * 40;
    if (score < best) { best = score; kind = near[i + 4]; }
  }
  return kind;
}

/** The squares around the points, a little wider than a road may be off. */
function squares(pts: Pt[]): Set<number> {
  const s = new Set<number>(), r = (NEAR * 1.5) / M;
  for (const [lat, lon] of pts) for (const a of [-r, r]) for (const o of [-r, r]) s.add(cell(lat + a, lon + o * 1.25));
  return s;
}

/** A stretch shorter than this isn't worth a line in the list, and other road up to this long doesn't break a stretch. */
const LEAST_KM = 2, JOIN_KM = 5;
/** Streets that aren't in the data (only through roads are): no longer than this, or in a city. */
const STREETS_KM = 2;

/** The stretches of one kind: from and to on the road, and how many km of it are really that kind. */
function parts(kinds: number[], kind: number, perPoint: number): Part[] {
  const out: { a: number; b: number; n: number }[] = [];
  kinds.forEach((k, i) => {
    if (k !== kind) return;
    const last = out[out.length - 1];
    if (last && (i - last.b) * perPoint <= JOIN_KM) { last.b = i + 1; last.n++; } else out.push({ a: i, b: i + 1, n: 1 });
  });
  return out.filter((p) => p.n * perPoint >= LEAST_KM).map((p) => {
    const from = Math.round(p.a * perPoint), to = Math.max(from + 1, Math.round(p.b * perPoint));
    return [from, to, Math.min(to - from, Math.round(p.n * perPoint))];
  });
}

/**
 * The gravel and unknown stretches of a road, null outside the area of the data (there the app says nothing). From the full-detail line,
 * not the stored 1 km one. `fixes`: what riders said about the road, the rider's own first; `sea`: km along the line that are on a ferry.
 */
export async function surfaceOf(line: Pt[], routeKm: number, fixes: Fix[] = [], sea: [number, number][] = []): Promise<Surface | null> {
  if (!inArea(line)) return null;
  const { pts, dir } = walk(line), want = squares(pts), near = new Map<number, number[]>();
  const keys = new Set([...want].map((id) => { const y = Math.floor(id / 100_000), x = id - y * 100_000; return `${Math.floor(x * CELL + 1e-9)},${Math.floor(y * CELL + 1e-9)}`; }));
  for (const k of keys) await addTile(k, want, near);
  let kinds = pts.map((p, i) => (sea.some(([a, b]) => (i * STEP) / 1000 >= a && (i * STEP) / 1000 <= b) ? SKIP : kindAt(p, dir[i], near.get(cell(...p)))));
  kinds = known(kinds, pts);
  const used = fixes.filter((f) => touches(f, line));
  const told: Surface["told"] = [];
  const perPoint = routeKm / Math.max(1, pts.length);
  // The first one counts, so the last is put in first.
  for (const f of [...used].reverse()) {
    const by = new Map<number, number[]>();
    f.line.forEach((b, i) => { if (i) addPiece(by, f.line[i - 1], b); });
    const on = pts.map((p, i) => kindAt(p, dir[i], by.get(cell(...p)), NEAR * 1.5) !== NONE);
    on.forEach((yes, i) => { if (yes && kinds[i] !== SKIP) kinds[i] = f.surface === "tar" ? TAR : GRAVEL; });
    if (f.mine) for (const [a, b] of parts(on.map(Number), 1, perPoint)) told.push({ id: f.id, at: [a, b], surface: f.surface });
  }
  return { v: SURFACE_V, sig: fixSig(used), gravel: parts(kinds, GRAVEL, perPoint), unknown: parts(kinds, UNKNOWN, perPoint), told: told.sort((a, b) => a.at[0] - b.at[0]) };
}

function addPiece(by: Map<number, number[]>, a: Pt, b: Pt) {
  const pad = 1, w = Math.floor(Math.min(a[1], b[1]) / CELL) - pad, e = Math.floor(Math.max(a[1], b[1]) / CELL) + pad;
  for (let y = Math.floor(Math.min(a[0], b[0]) / CELL) - pad; y <= Math.floor(Math.max(a[0], b[0]) / CELL) + pad; y++) for (let x = w; x <= e; x++) {
    const id = y * 100_000 + x, l = by.get(id);
    if (l) l.push(...a, ...b, GRAVEL); else by.set(id, [...a, ...b, GRAVEL]);
  }
}

/** Road that isn't in the data: a short bit goes with the road before it, a city street is tar, and anything longer is unknown. */
function known(kinds: number[], pts: Pt[]): number[] {
  const out = [...kinds];
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== NONE) continue;
    let j = i;
    while (j < out.length && out[j] === NONE) j++;
    const beside = i ? out[i - 1] : out[j] ?? UNKNOWN;
    const short = ((j - i) * STEP) / 1000 <= STREETS_KM && beside !== SKIP;
    for (let k = i; k < j; k++) out[k] = short ? beside : cityOf({ lat: pts[k][0], lon: pts[k][1] }) ? TAR : UNKNOWN;
    i = j;
  }
  return out;
}

/** The road between two distances of a day (km as the rider sees them), simple enough to keep with a rider's answer. */
export function stretchOf(line: Pt[], routeKm: number, from: number, to: number): Pt[] {
  const { pts, km } = walk(line), scale = (km * 1000) / STEP / routeKm;
  return pts.slice(Math.max(0, Math.floor(from * scale)), Math.ceil(to * scale) + 1).map(([a, b]) => [+a.toFixed(5), +b.toFixed(5)]);
}
