import { haversineKm } from "./geo";
import { inArea, type Fix } from "./gravel";
import { inTown } from "./towns";
import type { RoadLike } from "./types";
import { GRAVEL, kindOf, TAR, tileRoads, UNKNOWN, type Roads } from "./roadFile";

/**
 * A road that is mostly tar or mostly gravel (Jesse, Dec 27). The map service can't look for one, so the app does it itself, on the roads
 * in data/roads.bin. Only for a day that lies in Africa south of the equator.
 */
export type RoadPref = Exclude<RoadLike, "usual">;
type Pt = [number, number];

/** Km an hour on tar for each class of road, only to weigh one road against another. */
const TAR_KMH = [115, 100, 92, 85, 75, 55, 40], ROUGH_KMH = 40;
/**
 * Km an hour on tar in a town or city, for the riding time (Jesse, Dec 28: "we have to keep to speed limits in towns and cities"). Where the map has
 * a limit there it is mostly 60, on some main roads 80; robots and crossings take their share. The averages are an estimate, close to what the public
 * OSRM router counts for such roads; traffic is not in it. A motorway through a city keeps its own speed.
 */
const TOWN_KMH = [TAR_KMH[0], 60, 50, 50, 40, 40, 30];
/** How much longer a rider goes round: to stay on tar, or to ride on gravel. */
const OFF_TAR = 3, OFF_GRAVEL = 2.2;
/** Tracks are often only fit for a 4x4. */
const TRACK = 6, TRACK_COST = 2;
/** Motorcycles are not allowed in many national parks (Kruger, for one), and the map data doesn't say so. Main roads through a park are open. */
const PARK_COST = 4, MAIN_ROAD = 2;

/** Hours a km of road counts for, the lower the better. */
function cost(n: number, surface: number, pref: RoadPref): number {
  const { cls, park } = kindOf(n);
  const like = pref === "gravel" ? (surface === GRAVEL ? 1 : OFF_GRAVEL) / 60 : surface === TAR ? 1 / TAR_KMH[cls] : OFF_TAR / ROUGH_KMH;
  return like * (cls === TRACK ? TRACK_COST : 1) * (park && cls > MAIN_ROAD ? PARK_COST : 1);
}

/** The squares that a road up to `far` km long between two places can touch. */
function squares(a: Pt, b: Pt, far: number): string[] {
  const out: string[] = [], pad = far / 2 / 90 + 1;
  const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  for (let y = Math.floor(mid[0] - pad); y <= mid[0] + pad; y++) for (let x = Math.floor(mid[1] - pad); x <= mid[1] + pad; x++) {
    // The point of the square nearest to each place.
    const near = (p: Pt) => haversineKm(p, [Math.max(y, Math.min(y + 1, p[0])), Math.max(x, Math.min(x + 1, p[1]))]);
    if (near(a) + near(b) <= far) out.push(`${x},${y}`);
  }
  return out;
}

/** Places on the roads nearest to a spot: which road, after how many km of it, and how far off. */
type Spot = { road: number; at: number; off: number };

/** Metres between a spot and a line. */
function offLine([lat, lon]: Pt, line: Pt[]): number {
  const cos = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1][1] - lon) * cos, ay = line[i - 1][0] - lat, x = (line[i][1] - lon) * cos - ax, y = line[i][0] - lat - ay, l = x * x + y * y;
    const t = l ? Math.max(0, Math.min(1, -(ax * x + ay * y) / l)) : 0;
    best = Math.min(best, Math.hypot(ax + t * x, ay + t * y));
  }
  return best * 111_200;
}
/** How far off a road may be to count as the same one, in metres. */
const SAME = 60;

class Net {
  private ids = new Map<number, number>();
  lat: number[] = []; lon: number[] = [];
  from: number[] = []; to: number[] = []; km: number[] = []; w: number[] = []; kind: number[] = []; surface: number[] = [];
  /** Where each road's points are. */
  shape: { r: Roads; at: number; n: number }[] = [];

  /** `usual`: the usual road, where a border may be crossed. `fixes`: what riders said about roads, the one that counts first. */
  constructor(private pref: RoadPref, private usual: Pt[], private fixes: Fix[]) {}

  /** The map has many roads over a border without a border post, so only the crossing of the usual road is used. */
  private crossing(road: number): boolean {
    const p = this.points(road);
    return [p[0], p[Math.floor(p.length / 2)], p[p.length - 1]].every((x) => offLine(x, this.usual) < SAME * 5);
  }
  private told(road: number): number | undefined {
    const p = this.points(road), mid = p[Math.floor(p.length / 2)];
    const f = this.fixes.find((x) => x.line.some((q) => Math.abs(q[0] - mid[0]) < 0.01 && Math.abs(q[1] - mid[1]) < 0.01) && offLine(mid, x.line) < SAME);
    return f && (f.surface === "tar" ? TAR : GRAVEL);
  }

  private node(lat: number, lon: number): number {
    const key = Math.round((lon + 180) * 20_000) * 8_000_000 + Math.round((lat + 90) * 20_000);
    let id = this.ids.get(key);
    if (id === undefined) { this.ids.set(key, (id = this.lat.length)); this.lat.push(lat); this.lon.push(lon); }
    return id;
  }
  add(r: Roads) {
    const { surface, border } = kindOf(r.kind), w = cost(r.kind, surface, this.pref);
    let at = 0;
    r.count.forEach((n, i) => {
      const e = at + n - 1;
      this.from.push(this.node(r.lat[at], r.lon[at]));
      this.to.push(this.node(r.lat[e], r.lon[e]));
      this.km.push(r.km[i]); this.w.push(w); this.kind.push(r.kind); this.surface.push(surface);
      this.shape.push({ r, at, n });
      const road = this.shape.length - 1, told = this.fixes.length ? this.told(road) : undefined;
      if (told !== undefined) { this.surface[road] = told; this.w[road] = cost(r.kind, told, this.pref); }
      if (border && !this.crossing(road)) this.w[road] = Infinity;
      at += n;
    });
  }
  points(road: number): Pt[] {
    const { r, at, n } = this.shape[road];
    return Array.from({ length: n }, (_, i) => [r.lat[at + i], r.lon[at + i]]);
  }
  /** The roads a rider can start on or arrive by: the nearest one, and those up to a km further. Tracks and roads in a park only if there is nothing else. */
  spots(p: Pt): Spot[] {
    const all: (Spot & { last: boolean })[] = [], cos = Math.cos((p[0] * Math.PI) / 180), R = NEAR_KM / 111;
    this.shape.forEach(({ r, at, n }, road) => {
      let best = Infinity, on = 0, len = 0;
      for (let i = at; i < at + n - 1; i++) {
        const ax = (r.lon[i] - p[1]) * cos, ay = r.lat[i] - p[0], bx = (r.lon[i + 1] - p[1]) * cos, by = r.lat[i + 1] - p[0];
        const x = bx - ax, y = by - ay, l = Math.hypot(x, y);
        if (Math.min(ax, bx) < R && Math.max(ax, bx) > -R && Math.min(ay, by) < R && Math.max(ay, by) > -R) {
          const t = l ? Math.max(0, Math.min(1, -(ax * x + ay * y) / (l * l))) : 0, d = Math.hypot(ax + t * x, ay + t * y);
          if (d < best) { best = d; on = len + t * l; }
        }
        len += l;
      }
      if (best < R && this.w[road] < Infinity) all.push({ road, at: len ? on / len : 0, off: best * 111, last: kindOf(this.kind[road]).cls === TRACK });
    });
    const list = all.some((s) => !s.last) ? all.filter((s) => !s.last) : all;
    const least = list.reduce((a, s) => Math.min(a, s.off), Infinity);
    return list.filter((s) => s.off <= least + 1);
  }
}
/** A place further than this from any through road isn't on the map of roads. */
const NEAR_KM = 8;
/** Hours a km off the road counts for: the streets of a town between the place and the through road. */
const STREET = 1 / 25;

/** The cheapest way from one place to another: roads in order, with the direction each is ridden. */
function search(net: Net, a: Pt, b: Pt, least: number): { road: number; back: boolean; from: number; to: number }[] | null {
  const N = net.lat.length, E = net.km.length;
  const first = new Int32Array(N + 2), list = new Int32Array(2 * E);
  for (let e = 0; e < E; e++) { first[net.from[e] + 1]++; first[net.to[e] + 1]++; }
  for (let i = 0; i < N; i++) first[i + 1] += first[i];
  const fill = first.slice();
  for (let e = 0; e < E; e++) { list[fill[net.from[e]]++] = e; list[fill[net.to[e]]++] = e; }

  const start = net.spots(a), end = net.spots(b);
  if (!start.length || !end.length) return null;
  const dist = new Float64Array(N + 1).fill(Infinity), via = new Int32Array(N + 1).fill(-1), done = new Uint8Array(N + 1);
  const GOAL = N, cos = Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180) * 111.1;
  // Never more than the real distance times the cheapest road, or the search could miss the best way.
  const left = (n: number) => (n === GOAL ? 0 : Math.max(0, Math.hypot((net.lat[n] - b[0]) * 111.1, (net.lon[n] - b[1]) * cos) * 0.97 - NEAR_KM) * least);
  const heap = new Heap();
  const reach = (n: number, d: number, e: number) => { if (d < dist[n]) { dist[n] = d; via[n] = e; heap.push(d + left(n), n); } };
  const starts = new Map(start.map((s) => [s.road, s])), ends = new Map(end.map((s) => [s.road, s]));
  for (const s of start) {
    const h = net.km[s.road] * net.w[s.road];
    // via -2 - road: the road the day starts on.
    reach(net.from[s.road], s.off * STREET + h * s.at, -2 - s.road);
    reach(net.to[s.road], s.off * STREET + h * (1 - s.at), -2 - s.road);
  }
  let last = -1;
  const byNode = new Map<number, { road: number; h: number }[]>();
  for (const s of end) {
    const h = net.km[s.road] * net.w[s.road];
    for (const [n, x] of [[net.from[s.road], h * s.at], [net.to[s.road], h * (1 - s.at)]]) byNode.set(n, [...(byNode.get(n) ?? []), { road: s.road, h: x + s.off * STREET }]);
  }
  let lastRoad = -1;
  while (heap.size) {
    const n = heap.pop();
    if (done[n]) continue;
    done[n] = 1;
    if (n === GOAL) break;
    for (const g of byNode.get(n) ?? []) if (dist[n] + g.h < dist[GOAL]) { reach(GOAL, dist[n] + g.h, 0); last = n; lastRoad = g.road; }
    for (let i = first[n]; i < first[n + 1]; i++) {
      const e = list[i], m = net.from[e] === n ? net.to[e] : net.from[e];
      if (!done[m] && net.w[e] < Infinity) reach(m, dist[n] + net.km[e] * net.w[e], e);
    }
  }
  if (last < 0) return null;
  const out: { road: number; back: boolean; from: number; to: number }[] = [];
  const e1 = ends.get(lastRoad)!, fwd = net.from[lastRoad] === last;
  out.push({ road: lastRoad, back: !fwd, from: fwd ? 0 : 1, to: e1.at });
  let n = last;
  while (via[n] >= 0) {
    const e = via[n], back = net.from[e] === n;
    out.push({ road: e, back, from: back ? 1 : 0, to: back ? 0 : 1 });
    n = back ? net.to[e] : net.from[e];
  }
  const e0 = -2 - via[n], s0 = starts.get(e0)!, back0 = net.from[e0] === n;
  out.push({ road: e0, back: back0, from: s0.at, to: back0 ? 0 : 1 });
  return out.reverse();
}

class Heap {
  private k: number[] = []; private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    let i = this.k.length;
    this.k.push(key); this.v.push(val);
    while (i) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= key) break;
      this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p;
    }
    this.k[i] = key; this.v[i] = val;
  }
  pop(): number {
    const top = this.v[0], key = this.k.pop()!, val = this.v.pop()!, n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.k[c + 1] < this.k[c]) c++;
        if (this.k[c] >= key) break;
        this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
      }
      this.k[i] = key; this.v[i] = val;
    }
    return top;
  }
}

/** The part of a line between two shares of its length; the other way round when `from` is larger. */
function cut(pts: Pt[], from: number, to: number): Pt[] {
  if (from > to) return cut([...pts].reverse(), 1 - from, 1 - to);
  if (from <= 0 && to >= 1) return pts;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversineKm(pts[i - 1], pts[i]));
  const all = cum[cum.length - 1], spot = (km: number): Pt => {
    const i = Math.max(1, cum.findIndex((c) => c >= km)), t = (km - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), [p, q] = [pts[i - 1], pts[i]];
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  };
  return [spot(from * all), ...pts.filter((_, i) => cum[i] > from * all && cum[i] < to * all), spot(to * all)];
}

/** `min`: riding minutes if it were all open tar road; lib/hours.ts takes the time for gravel. `tarKmh`: the average on the tar, slower in towns; null without tar. `rough`: km of gravel and unknown road. `park`: km on small roads in a national park. */
export type Found = { line: Pt[]; km: number; min: number; tarKmh: number | null; gravel: number; rough: number; park: number };
type Part = Omit<Found, "tarKmh"> & { tarHours: number };
const nothing = (): Part => ({ line: [], km: 0, min: 0, tarHours: 0, gravel: 0, rough: 0, park: 0 });

/** The share of a line that is in a town or city, looked at every 200 m. */
function townShare(pts: Pt[]): number {
  let town = 0, all = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], d = haversineKm(a, b), n = Math.ceil(d / 0.2);
    for (let k = 0; k < n; k++) if (inTown([a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, a[1] + ((b[1] - a[1]) * (k + 0.5)) / n])) town += d / n;
    all += d;
  }
  return all ? town / all : 0;
}

/** The road between two places, null when there is none in the data. */
async function between(a: Pt, b: Pt, pref: RoadPref, usual: Pt[], fixes: Fix[]): Promise<Part | null> {
  const net = new Net(pref, usual, fixes);
  // Room for a detour, also on a short day.
  for (const k of squares(a, b, haversineKm(a, b) * 1.3 + 80)) for (const r of await tileRoads(k)) net.add(r);
  const way = search(net, a, b, pref === "gravel" ? 1 / 60 : 1 / TAR_KMH[0]);
  if (!way) return null;
  const out = nothing();
  for (const { road, from, to } of way) {
    const share = Math.abs(to - from), km = net.km[road] * share, { cls, park } = kindOf(net.kind[road]), surface = net.surface[road];
    if (!share) continue;
    const pts = cut(net.points(road), from, to);
    out.line.push(...(out.line.length ? pts.slice(1) : pts));
    out.km += km;
    out.min += (km / TAR_KMH[cls]) * 60;
    if (surface === GRAVEL) out.gravel += km;
    if (surface === GRAVEL || surface === UNKNOWN) out.rough += km;
    else { const town = townShare(pts); out.tarHours += km * (town / TOWN_KMH[cls] + (1 - town) / TAR_KMH[cls]); }
    if (park && cls > MAIN_ROAD) out.park += km;
  }
  return out.line.length > 1 ? out : null;
}

/**
 * The road past all these places in order. `usual`: the map service's road between them, in full detail. Null outside the area of the data, or
 * when some part can't be ridden: the usual road is used then.
 */
export async function findRoad(points: Pt[], pref: RoadPref, usual: Pt[], fixes: Fix[] = []): Promise<Found | null> {
  if (!inArea(points) || !inArea(usual)) return null;
  const all = nothing();
  for (let i = 1; i < points.length; i++) {
    if (haversineKm(points[i - 1], points[i]) < 0.2) continue;
    const f = await between(points[i - 1], points[i], pref, usual, fixes);
    if (!f) return null;
    all.line.push(...f.line);
    for (const k of ["km", "min", "tarHours", "gravel", "rough", "park"] as const) all[k] += f[k];
  }
  const { tarHours, ...road } = all;
  return road.line.length > 1 ? { ...road, tarKmh: tarHours ? Math.round((road.km - road.rough) / tarHours) : null } : null;
}

/** Roads this near are the same road, in metres. */
const APART = 300;
/**
 * Up to three spots on a road where it runs somewhere else than the usual one: Google Maps rides past them, or it would take the usual road.
 * Empty when it is the same road.
 */
export function guides(line: Pt[], usual: Pt[]): Pt[] {
  const spots: Pt[] = [];
  let since = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], d = haversineKm(a, b);
    for (let at = 1 - since; at <= d; at++) spots.push([a[0] + ((b[0] - a[0]) * at) / d, a[1] + ((b[1] - a[1]) * at) / d]);
    since = (since + d) % 1;
  }
  const apart = spots.filter((p) => offLine(p, usual) > APART);
  if (apart.length < 2) return [];
  return [...new Set([1 / 6, 1 / 2, 5 / 6].map((s) => apart[Math.floor(apart.length * s)]))].map(([a, b]) => [+a.toFixed(5), +b.toFixed(5)]);
}
