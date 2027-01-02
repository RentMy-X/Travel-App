import { fetchJson, USER_AGENT } from "./http";
import { preferredStation } from "./stations";
import { inSpot, type Spot } from "./tips";
import { haversineKm, reverseTown, townLabel } from "./geo";
import type { FuelPlan, FuelStop, Place, Vehicle } from "./types";
import { type City, cityOf, nearestTown, stopTown, townsOnly, withoutNeighbours } from "./cities";
import { familiar, isMunicipality } from "./names";
import { closerParts, crossesElsewhere } from "./borders";
import { shortFerry, shortSail } from "./ferry";
import { fastNear } from "./hours";
import { twisty } from "./twisty";
import { gravelKm, inArea, unknownKm, type Fix, type Surface } from "./gravel";
import { surfaceOf } from "./surface";
import { sideRoads } from "./sideRoad";
import { fuelPlace, NEAR_FUEL_KM, ON_THE_WAY_KM } from "./nearFuel";
import { findRoad, guides, type RoadPref } from "./finder";
import { BEDS, gCountAround, MEALS, type FerryPart, FUEL, geoapifyKey, gPlacesInBox, gRoute, gTownsAround, TOWNS } from "./geoapify";

type Station = { name: string; lat: number; lon: number; km: number; offset_m: number; brand?: string; cluster?: number; title?: string; preferred?: boolean };
type El = { lat: number; lon: number; city?: string; brand?: string; title?: string };

/** The backup for Geoapify. It can't look for a road without a ferry, but it does say where the ferries are. */
async function osrm(points: Place[]): Promise<{ line: [number, number][]; km: number; min?: number; ferries: FerryPart[] }> {
  const coords = points.map((p) => `${p.lon},${p.lat}`).join(";");
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`;
  const j = await fetchJson<{ code: string; routes: { distance: number; duration?: number; geometry: { coordinates: [number, number][] };
    legs?: { steps?: { mode?: string; name?: string; distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] }[] }[] }>(url, { timeoutMs: 20000 });
  if (j.code !== "Ok" || !j.routes.length) throw new Error("no driving route found between these places");
  const r = j.routes[0], line = r.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]);
  const ferries: FerryPart[] = [];
  let at = 0;
  const find = (p: [number, number]) => { const i = line.findIndex((q, n) => n >= at && haversineKm(q, [p[1], p[0]]) < 0.05); return i < 0 ? at : i; };
  for (const s of (r.legs ?? []).flatMap((l) => l.steps ?? [])) {
    const c = s.geometry.coordinates, from = find(c[0]);
    at = from;
    if (s.mode !== "ferry") continue;
    at = find(c[c.length - 1]);
    if (s.distance > 300) ferries.push({ from, to: at, km: s.distance / 1000, min: Math.round(s.duration / 60), text: s.name });
  }
  const min = (r.duration ?? 0) / 60 - ferries.reduce((a, x) => a + x.min, 0);
  return { line, km: r.distance / 1000, ...(min > 0 ? { min } : {}), ferries };
}

/**
 * Route: Geoapify motorcycle routing when there's a key, else (or if it fails) the public OSRM server. [lat, lon] points.
 * Geoapify's motorcycle mode sometimes goes a long way round small border posts and gravel roads (Rietfontein to
 * Keetmanshoop: 722 km instead of 231 km through Klein Menasse, Jesse Dec 22). When its route is much longer than
 * the straight line, OSRM is asked too and the clearly shorter one is used, with a note for the rider.
 */
/**
 * When the usual map service sends a day a long way round and the direct route is clearly shorter, the rider
 * decides (Jesse, Dec 23): "short" (more direct, may be rougher), "long" (the usual service's route), or not yet
 * decided (Jesse, Dec 23: uses the usual longer route until the rider chooses; many riders prefer it).
 */
export type RouteChoice = "short" | "long" | null;
/** Ferry or road (Jesse, Dec 24): the road route is used unless the rider picks the ferry, there is no other way, or a short ferry saves a long detour (Dec 27). */
export type FerryChoice = "ferry" | "road" | null;
export type FerryInfo = NonNullable<FuelPlan["ferry"]>;
type Routed = { line: [number, number][]; km: number; min?: number; tarKmh?: number | null; note?: string; alt?: NonNullable<FuelPlan["route_alt"]>; altLine?: [number, number][]; // the shorter road in full detail, while the rider still has to choose
  ferry?: FerryInfo; sea?: [number, number][]; pref?: FuelPlan["pref"]; calm?: FuelPlan["calm"] };

/** Km along the line of each ferry crossing, [from, to]. */
function seaKm(line: [number, number][], parts: FerryPart[]): [number, number][] {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + haversineKm(line[i - 1], line[i]));
  return parts.map((p) => [cum[Math.min(p.from, cum.length - 1)], cum[Math.min(p.to, cum.length - 1)]]);
}

/** A ferry route's own facts. `quick`: short crossings in countries with fast roads, where ferries go often, so the rider isn't asked how long it takes. */
function ferryOf(line: [number, number][], km: number, parts: FerryPart[]) {
  const sea = parts.reduce((t, f) => t + f.km, 0), sail_min = parts.reduce((t, f) => t + f.min, 0);
  const quick = shortSail({ sea_km: sea, sail_min }) && parts.every((p) => [p.from, p.to].every((i) => fastNear(line[Math.min(i, line.length - 1)])));
  return { sea_km: Math.round(sea), sail_min, text: parts.map((f) => f.text).filter(Boolean).join("; ") || undefined, ride_km: Math.round(km - sea), ...(quick ? { quick } : {}) };
}

/** Our own road has to be this much better than the usual one, or the day keeps the usual one: km more gravel, or km less of it. */
const BETTER_KM = 2;
/**
 * The road the rider likes (Jesse, Dec 27): mostly tar or mostly gravel, when there is one that is better for it than the usual road. Not
 * on a day with a ferry, and not outside the area of lib/finder.ts. Then the plan has the usual road, and says so in `pref`.
 */
async function liked(points: Place[], want: RoadPref, ferryChoice: FerryChoice, fixes: Fix[] = [], known?: Routed): Promise<Routed> {
  const usual = known ?? (await route(points, null, ferryChoice, true));
  if (usual.sea?.length) return { ...usual, pref: { want, found: false } };
  try {
    const now = await surfaceOf(usual.line, usual.km, fixes), own = now && (await findRoad(points.map((p) => [p.lat, p.lon]), want, usual.line, fixes));
    if (!now || !own) return { ...usual, pref: { want, found: false } };
    const better = want === "gravel" ? own.gravel - gravelKm(now) : gravelKm(now) + unknownKm(now) - own.rough;
    const guide = better >= BETTER_KM ? guides(own.line, usual.line) : [];
    if (!guide.length) return { ...usual, pref: { want, found: true } };
    return { line: own.line, km: own.km, min: own.min, tarKmh: own.tarKmh, pref: { want, found: true, guide, ...(own.park >= 1 ? { park_km: Math.round(own.park) } : {}) } };
  } catch (e) { console.error("Finding a road failed", e); return { ...usual, pref: { want, found: false } }; }
}

/** Staying off motorways may make a day this much longer; beyond that it is no road for the same day. */
const CALM_MOST = 1.6;
/**
 * The road of a day with the rider's own maximum (Jesse, Dec 27): off motorways, where another road goes there too. Null when it is the usual
 * road, or the app can't tell: on a day with a ferry, and when the backup map service has to answer.
 */
async function calmer(points: Place[], usual: Routed): Promise<Routed | null> {
  if (!geoapifyKey() || usual.sea?.length || usual.ferry || usual.pref?.guide) return null;
  try {
    const c = await gRoute(points, true, "calm");
    if (c.ferries.length || c.km > usual.km * CALM_MOST) return null;
    const guide = guides(c.line, usual.line);
    return guide.length ? { line: c.line, km: c.km, min: c.min, ...(usual.pref ? { pref: usual.pref } : {}), calm: { guide } } : null;
  } catch (e) { console.error("Finding a road without motorways failed", e); return null; }
}
/** The road without fuel stops or questions: as the rider likes it, and off motorways with `calm`. */
async function plainRoad(points: Place[], pref: RoadPref | null, ferry: FerryChoice, fixes: Fix[] = [], calm = false): Promise<Routed> {
  const r = pref ? await liked(points, pref, ferry, fixes) : await route(points, null, ferry, true);
  return (calm && (await calmer(points, r))) || r;
}

async function route(points: Place[], choice: RouteChoice = null, ferryChoice: FerryChoice = null, lineOnly = false): Promise<Routed> {
  // The backup only: it doesn't know whether there is a road without the ferry.
  const backup = async (): Promise<Routed> => {
    const { ferries, ...o } = await osrm(points);
    if (!ferries.length) return o;
    return { ...o, ferry: { ...ferryOf(o.line, o.km, ferries), only: true, unsure: true, chosen: "ferry", decided: true }, sea: seaKm(o.line, ferries) };
  };
  if (!geoapifyKey()) return backup();
  let g: Awaited<ReturnType<typeof gRoute>>;
  try { g = await gRoute(points); } catch (e) { console.error("Geoapify route failed, using OSRM", e); return backup(); }
  if (g.ferries.length) {
    // A ferry on the usual route: ask for a road route too. The road is the default; the ferry only if the rider picks
    // it or there is no road (the avoid-ferries route still takes one, or none is found).
    let road: Awaited<ReturnType<typeof gRoute>> | null = null;
    try { road = await gRoute(points, true); } catch (e) { console.error("Geoapify route without ferries failed", e); }
    const hasRoad = !!road && !road.ferries.length;
    const base = { ...ferryOf(g.line, g.km, g.ferries), road_km: hasRoad ? Math.round(road!.km) : undefined };
    const short = hasRoad && shortFerry(base);
    const info: FerryInfo = {
      ...base, only: !hasRoad, chosen: hasRoad && ferryChoice !== "ferry" && !(short && !ferryChoice) ? "road" : "ferry", decided: !hasRoad || !!ferryChoice || short,
    };
    if (info.chosen === "road") return { line: road!.line, km: road!.km, min: road!.min, ferry: { ...info, ...(info.decided ? {} : { other: thinLine(g.line) }) } };
    return { line: g.line, km: g.km, min: g.min, ferry: info, sea: seaKm(g.line, g.ferries) };
  }
  // Only the usual road is asked for: the lookups below are for offering the rider another one.
  if (lineOnly) return g;
  let crow = 0;
  for (let i = 1; i < points.length; i++) crow += haversineKm([points[i - 1].lat, points[i - 1].lon], [points[i].lat, points[i].lon]);
  if (g.km < crow * 1.5 + 40) return shorterRoad(points, g, choice);
  try {
    const o = await osrm(points);
    if (o.km < g.km * 0.85 && !o.ferries.length) {
      const alt = { short_km: Math.round(o.km), long_km: Math.round(g.km), decided: !!choice, ...(inArea(o.line) ? { short_border: crossesElsewhere(o.line, g.line) } : {}) };
      if (choice !== "short") return { ...g, alt: { ...alt, chosen: "long", ...(choice ? {} : { other: thinLine(o.line) }) }, ...(choice ? {} : { altLine: o.line }) };
      return { ...o, alt: { ...alt, chosen: "short" }, note: `You chose the shorter route of ${Math.round(o.km)} km (the usual one is ${Math.round(g.km)} km). Check it before you go.` };
    }
  } catch (e) { console.error("OSRM check failed", e); }
  return g;
}

/**
 * A clearly shorter road than the quickest one (Jesse, Dec 25: Bloemfontein to De Aar through Koffiefontein and
 * Philipstown is 27 km shorter than the N1 through Hanover): offered as a choice, named by the towns where the two
 * roads differ. "Clearly" = at least 15 km and 5% shorter. Riding times are left out: the map's car times can be wrong
 * (here the planner said 55 min slower, Google 15 min faster). The usual road is used until the rider picks.
 */
export async function shorterRoad(points: Place[], g: { line: [number, number][]; km: number; min?: number }, choice: RouteChoice): Promise<Routed> {
  let s: Awaited<ReturnType<typeof gRoute>>;
  try { s = await gRoute(points, false, "short"); } catch (e) { console.error("Geoapify shortest route failed", e); return g; }
  if (s.ferries.length || s.km > g.km - 15 || s.km > g.km * 0.95) return g;
  const [shortVia, longVia] = [await viaTowns(s.line, g.line, points), await viaTowns(g.line, s.line, points)];
  // Jesse (Dec 25): warn that the shorter road may be rougher; name a smaller border post when it crosses a border somewhere the usual road does not.
  const shortBorder = crossesElsewhere(s.line, g.line);
  const alt = { short_km: Math.round(s.km), long_km: Math.round(g.km), decided: !!choice, kind: "shorter" as const, short_via: shortVia, long_via: longVia, short_border: shortBorder };
  return choice === "short" ? { line: s.line, km: s.km, min: s.min, alt: { ...alt, chosen: "short" } } : { ...g, alt: { ...alt, chosen: "long", ...(choice ? {} : { other: thinLine(s.line) }) }, ...(choice ? {} : { altLine: s.line }) };
}

/** The line as it is stored: a point about every 1 km. */
export const thinLine = (line: [number, number][]) => sample(line, 1).map((s) => [+s.pt[0].toFixed(4), +s.pt[1].toFixed(4)] as [number, number]);

/**
 * The road a day's plan does not use, while the rider still has to choose (Jesse, Dec 26: both on the map), in full detail. For plans
 * made before its line or its surface was stored; null when the map service now gives a different road than the one on the button.
 */
export async function otherRoad(points: Place[], f: FuelPlan): Promise<[number, number][] | null> {
  const a = f.route_alt;
  const r = f.ferry ? await gRoute(points) : a?.kind === "shorter" ? await gRoute(points, false, "short") : await osrm(points);
  const km = f.ferry ? f.ferry.ride_km + f.ferry.sea_km : a?.short_km;
  return km && Math.abs(r.km - km) <= 5 ? r.line : null;
}

/** Up to two towns on `a` where it runs more than 8 km away from `b` (to tell the two roads apart). */
async function viaTowns(a: [number, number][], b: [number, number][], ends: Place[]): Promise<string[]> {
  const pa = sample(a, 2).map((x) => x.pt), pb = sample(b, 2).map((x) => x.pt);
  const apart = pa.filter((p) => pb.every((q) => Math.abs(p[0] - q[0]) > 0.07 || Math.abs(p[1] - q[1]) > 0.08 || haversineKm(p, q) > 8));
  if (!apart.length) return [];
  const picks = [0.15, 0.85, 0.5].map((f) => apart[Math.floor(apart.length * f)]);
  const names: string[] = [];
  for (const p of picks) {
    if (names.length >= 2) break;
    try {
      const t = (await gTownsAround(p[0], p[1], 25000)).filter((x) => !ends.some((e) => e.name.split(",")[0] === x.name))
        .sort((x, y) => Number(y.big) - Number(x.big) || haversineKm(p, [x.lat, x.lon]) - haversineKm(p, [y.lat, y.lon]))[0];
      if (t && !names.includes(t.name)) names.push(t.name);
    } catch (e) { console.error("Town lookup for a road failed", e); }
  }
  return names;
}

/** The road of a planned day once more, in full detail. Null when the map service now gives another road. */
export async function roadOf(points: Place[], f: FuelPlan, fixes: Fix[] = []): Promise<Routed | null> {
  const r = f.calm || f.pref ? await plainRoad(points, f.pref?.want ?? null, f.ferry?.chosen ?? null, fixes, !!f.calm) : f.ferry || f.route_alt ? await route(points, f.route_alt?.chosen ?? null, f.ferry?.chosen ?? null) : await route(points, null, null, true);
  return Math.abs(r.km - f.route_km) <= 5 ? r : null;
}

/** Surfaces are extra: a day is planned without them when the file can't be read. Undefined: look again later. */
async function surfaces(r: Pick<Routed, "line" | "km" | "sea">, fixes: Fix[] = []): Promise<{ surface?: Surface | null }> {
  try { return { surface: await surfaceOf(r.line, Math.round(r.km), fixes, r.sea) }; } catch (e) { console.error("Road surfaces failed", e); return {}; }
}

/** The usual road of a day beside the ones that are mostly tar and mostly gravel, without fuel stops. */
export async function compareRoads(points: Place[], ferry: FerryChoice, fixes: Fix[], calm = false) {
  const usual = await plainRoad(points, null, ferry, fixes, calm), out: (Awaited<ReturnType<typeof facts>> & { pref?: FuelPlan["pref"] })[] = [await facts(usual, fixes)];
  for (const want of ["tar", "gravel"] as const) {
    const r = await liked(points, want, ferry, fixes, usual);
    out.push({ ...(r.pref?.guide ? await facts(r, fixes) : out[0]), pref: r.pref });
  }
  const [u, tar, gravel] = out;
  return { usual: u, tar, gravel };
}

/** Points roughly every `stepKm` along the line, each with its distance from the start. */
function sample(line: [number, number][], stepKm: number): { pt: [number, number]; km: number }[] {
  const out = [{ pt: line[0], km: 0 }];
  let km = 0;
  let since = 0;
  for (let i = 1; i < line.length; i++) {
    const d = haversineKm(line[i - 1], line[i]);
    km += d;
    since += d;
    if (since >= stepKm || i === line.length - 1) {
      out.push({ pt: line[i], km });
      since = 0;
    }
  }
  return out;
}

// Public Overpass servers, tried in turn: any one can be busy or rate-limit us.
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

type OverpassEl = { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

/** One Overpass call. Busy servers answer with an XML/HTML error page instead of JSON, so read text first. */
async function overpass(endpoint: string, q: string, signal: AbortSignal, timeoutMs = 45000): Promise<OverpassEl[]> {
  const res = await fetch(endpoint, {
    method: "POST",
    body: new URLSearchParams({ data: q }),
    headers: { "User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    cache: "no-store",
  });
  const text = await res.text();
  try {
    const j = JSON.parse(text) as { elements: OverpassEl[]; remark?: string };
    if (j.remark && /error|timed out/i.test(j.remark) && !j.elements.length) throw new Error(j.remark);
    return j.elements;
  } catch (e) {
    if (e instanceof SyntaxError) {
      const msg = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").match(/(Error|runtime error|rate_limited|Too Many)[^.]{0,80}/i)?.[0];
      throw new Error(`${new URL(endpoint).host} is busy (${res.status}${msg ? `: ${msg.trim()}` : ""})`);
    }
    throw e;
  }
}

/** Ask all Overpass servers at once and take the first good answer; the others are cancelled. */
async function overpassAny(q: string, what: string, timeoutMs = 45000): Promise<OverpassEl[]> {
  const stop = new AbortController();
  try {
    return await Promise.any(OVERPASS.map((e) => overpass(e, q, stop.signal, timeoutMs)));
  } catch (e) {
    const first = e instanceof AggregateError ? (e.errors[0] as Error)?.message : (e as Error).message;
    throw new Error(`all ${what} servers are busy right now (${first ?? "no answer"})`);
  } finally {
    stop.abort();
  }
}

/** `around`: the fuel in the area. Of the towns this close to the stop, the one with most of it is named, because riders may not know a small place beside it. */
const KNOWN_KM = 10;
/** Town names for the chosen fuel stops. Overpass first (one small query), then Photon / Nominatim per stop. */
export async function nameStops(stops: { lat: number; lon: number; city?: string; around?: City[] }[]): Promise<string[]> {
  const todo = stops.filter((s) => !s.city);
  let places: { name: string; lat: number; lon: number; big: boolean }[] = [];
  if (todo.length && geoapifyKey()) {
    try {
      for (const s of todo) places.push(...(await gTownsAround(s.lat, s.lon, 30000)));
    } catch (e) { console.error("Geoapify towns failed", e); places = []; }
  }
  if (todo.length && !places.length) {
    const q = `[out:json][timeout:25];(${todo.map((s) => `node[place~"^(city|town|village)$"](around:30000,${s.lat.toFixed(4)},${s.lon.toFixed(4)});`).join("")});out tags;`;
    try {
      places = townsOnly((await overpassAny(q, "map", 25000))
        .filter((el) => el.tags?.name && el.lat != null)
        .map((el) => ({ name: el.tags!["name:en"] || el.tags!.name, lat: el.lat!, lon: el.lon!, big: el.tags!.place !== "village" })));
    } catch {
      /* fall back to the per-stop lookups below */
    }
  }
  const out: string[] = [];
  for (const s of stops) {
    const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => haversineKm([a.lat, a.lon], [b.lat, b.lon]);
    const towns = s.around ? places.filter((p) => p.big && km(p, s) <= KNOWN_KM) : [];
    if (towns.length) {
      const has = new Map(towns.map((t) => [t, 0]));
      for (const f of s.around!) { const t = towns.reduce((a, b) => (km(b, f) < km(a, f) ? b : a)); if (km(t, f) <= FUEL_NEAR_KM) has.set(t, has.get(t)! + 1); }
      out.push(townLabel([towns.reduce((a, b) => (has.get(b)! > has.get(a)! || (has.get(b) === has.get(a) && km(b, s) < km(a, s)) ? b : a))], s.lat, s.lon));
      continue;
    }
    // One at a time: Nominatim allows one request a second.
    out.push((s.city && !isMunicipality(s.city) ? stopTown({ ...s, name: s.city }) : "") || townLabel(places, s.lat, s.lon) || (await reverseTown(s.lat, s.lon)) || "Refueling Point (town lookup failed, tap Re-plan)");
  }
  return out.map((n, i) => familiar(n, stops[i]));
}

/** Fuel stations within `radiusM` of the route. Queries small boxes along the route, then filters by distance. */
async function stationsAlong(samples: { pt: [number, number]; km: number }[], radiusM: number, opts: Pick<FuelOpts, "blocked" | "good"> = {}): Promise<Station[]> {
  const pad = radiusM / 111000 + 0.005;
  let els: El[] | null = null;
  if (geoapifyKey()) {
    try {
      els = [];
      // Boxes of about 60 km of route each, one after the other (stays well inside the free plan's rate limit).
      for (let i = 0; i < samples.length; i += 60) {
        const chunk = samples.slice(i, i + 61);
        const lats = chunk.map((c) => c.pt[0]);
        const lons = chunk.map((c) => c.pt[1]);
        const found = await gPlacesInBox(FUEL, [Math.min(...lats) - pad, Math.min(...lons) - pad, Math.max(...lats) + pad, Math.max(...lons) + pad]);
        // No town from the station's own address: Geoapify's "city" is often the municipality. nameStops finds the nearest real town.
        els.push(...found.filter((p) => !isClosed({ ...(p.datasource?.raw ?? {}), name: p.name }))
          .map((p) => ({ lat: p.lat, lon: p.lon, brand: (p.datasource?.raw?.brand as string | undefined) || p.name, title: p.name ?? (p.datasource?.raw?.name as string | undefined) })));
      }
    } catch (e) { console.error("Geoapify fuel stations failed, using Overpass", e); els = null; }
  }
  if (!els) els = await overpassStations(samples, pad);
  // Stations a rider reported closed or without fuel are never used (src/lib/tips.ts). Preferred ones (src/lib/stations.ts,
  // and good stops from the tips) are marked, and named by their own label where there is no town to name.
  return nearRoute(els, samples, radiusM).flatMap((s) => {
    const names = [s.title, s.brand];
    if (inSpot(s, opts.blocked ?? [])) return [];
    const pref = preferredStation({ lat: s.lat, lon: s.lon, names });
    return [pref || inSpot(s, opts.good ?? []) ? { ...s, preferred: true, name: pref?.label ?? s.name } : s];
  });
}

async function overpassStations(samples: { pt: [number, number]; km: number }[], pad: number): Promise<El[]> {
  const boxes: string[] = [];
  for (let i = 0; i < samples.length; i += 25) {
    const chunk = samples.slice(i, i + 26);
    const lats = chunk.map((c) => c.pt[0]);
    const lons = chunk.map((c) => c.pt[1]);
    const bb = [Math.min(...lats) - pad, Math.min(...lons) - pad, Math.max(...lats) + pad, Math.max(...lons) + pad].map((x) => x.toFixed(4)).join(",");
    boxes.push(`node[amenity=fuel](${bb});way[amenity=fuel](${bb});`);
  }
  const els = await overpassAny(`[out:json][timeout:40];(${boxes.join("")});out center tags;`, "Refueling Point");
  return els.flatMap((el) => {
    if (isClosed(el.tags ?? {})) return [];
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    return lat == null || lon == null ? [] : [{ lat, lon, city: el.tags?.["addr:city"], brand: el.tags?.brand || el.tags?.name, title: el.tags?.name }];
  });
}

function nearRoute(els: El[], samples: { pt: [number, number]; km: number }[], radiusM: number): Station[] {
  const out: Station[] = [];
  // A single point (the end of a day, the spot of a tip) is a road of no length.
  if (samples.length === 1) samples = [samples[0], samples[0]];
  for (const { lat, lon, city, brand, title } of els) {
    // Distance to the road itself (between the ~1 km points), not to the nearest point: a station on the road
    // could otherwise look up to 500 m off it.
    let best = { km: 0, d: Infinity };
    const cos = Math.cos((lat * Math.PI) / 180);
    for (let i = 1; i < samples.length; i++) {
      const [a, b] = [samples[i - 1], samples[i]];
      const ax = (a.pt[1] - lon) * cos, ay = a.pt[0] - lat, bx = (b.pt[1] - lon) * cos, by = b.pt[0] - lat;
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy) * 111.2;
      if (d < best.d) best = { km: a.km + t * (b.km - a.km), d };
    }
    if (best.d * 1000 > radiusM) continue;
    // Only the town is shown (filled in later for the chosen stops); the Map button finds the exact spot.
    out.push({ name: city ?? "", lat, lon, km: best.km, offset_m: Math.round(best.d * 1000), brand, title });
  }
  return out.sort((a, b) => a.km - b.km);
}

/**
 * How good a fuel stop a station is (Jesse, Dec 22: the app picked lonely stations and passed the big ones).
 * Several stations together mean a town or a highway service area; a known brand and being right on the road help.
 */
function stopScore(s: Station, pos: number, refuelKm: number): number {
  const along = (s.km - pos) / refuelKm; // 1 = exactly at the planned refuel distance
  const truck = /truck|diesel depot|depot/i.test(s.brand ?? "");
  // Being beside the road matters most: every 100 m off the route costs as much as a missing brand would after 600 m.
  return Math.min(s.cluster ?? 1, 4) * 8 + (s.brand ? 12 : 0) - s.offset_m / 50 - (s.offset_m > ON_ROUTE_M ? 15 : 0) - (truck ? 20 : 0)
    + Math.min(along, 1) * 25 - (along > 1 ? 15 : 0) + (s.preferred ? 25 : 0);
}

/** Map data that marks a station as closed or no longer in use ("Temporarily closed" in the name, disused tags). */
function isClosed(t: Record<string, unknown>): boolean {
  const str = (k: string) => (typeof t[k] === "string" ? (t[k] as string) : "");
  if (Object.keys(t).some((k) => /^(disused|abandoned|was|demolished|razed|closed):/.test(k))) return true;
  if (/^(off|closed)$/i.test(str("opening_hours").trim())) return true;
  return /\b(temporarily )?closed\b|\bdisused\b|\bderelict\b/i.test(`${str("name")} ${str("description")} ${str("note")} ${str("operational_status")}`);
}

export { ON_ROUTE_M } from "./limits";
import { closerKm, ON_ROUTE_M } from "./limits";

export type FuelOpts = {
  skipped?: { lat: number; lon: number }[]; // stations the rider skipped: never suggested again
  pins?: { lat: number; lon: number }[]; // stations the rider chose: always used
  route?: RouteChoice; // the rider's choice between a shorter, rougher route and the usual longer one
  blocked?: Spot[]; // closed or without fuel according to a tip: never used, not even when chosen before
  good?: Spot[]; // good stops according to a tip: preferred
  passed?: { lat: number; lon: number }[]; // spots the rider already reached today: look for fuel further on if there is any
  startUsed?: number; // km already ridden on this tank when the day starts (the night's stop had no fuel)
  startNear?: string | null; // where the rider filled up close to the night's stop: startUsed is the way back from there
  ferry?: FerryChoice; // the rider's choice between a ferry and the road route
  fixes?: Fix[]; // what riders said about the surface of roads
  pref?: RoadPref | null; // the road the rider likes, for the trip or this day
  calm?: boolean; // a day with the rider's own maximum: off motorways
};
const near = (a: { lat: number; lon: number }, b: { lat: number; lon: number }, m: number) => haversineKm([a.lat, a.lon], [b.lat, b.lon]) * 1000 <= m;

/** The day's road and every usable station along it (closed and skipped ones left out), merged per spot. */
async function stationsOnRoute(places: Place[], opts: FuelOpts) {
  const own = opts.calm || opts.pref ? await plainRoad(places, opts.pref ?? null, opts.ferry ?? null, opts.fixes, opts.calm) : null;
  // Without another road, a slow day has the usual road, with the questions that belong to it.
  const r = own && (opts.pref || own.calm) ? own : await route(places, opts.route ?? null, opts.ferry ?? null);
  const samples = sample(r.line, 1);
  const stations = (await stationsAlong(samples, 1500, opts)).filter((s) => !(opts.skipped ?? []).some((k) => near(k, s, 150)));
  // On a ferry the bike isn't ridden (Jesse, Dec 24): distances count riding km only, so km at sea use no fuel.
  const sea = r.sea ?? [];
  const ride = (k: number) => k === Infinity ? k : k - sea.reduce((t, [a, b]) => t + Math.max(0, Math.min(k, b) - a), 0);
  const closer = closerParts(r.line).map(([a, b]) => [ride(a), ride(b)] as const);
  if (sea.length) {
    for (const s of stations) s.km = ride(s.km);
    for (const s of samples) s.km = ride(s.km);
    r.km = ride(r.km);
  }
  // Merge stations at the same spot (both sides of the road, or a node and a way).
  const uniq: Station[] = [];
  for (const s of stations) if (!uniq.some((u) => Math.abs(u.km - s.km) < 0.3 && haversineKm([u.lat, u.lon], [s.lat, s.lon]) < 0.4)) uniq.push(s);
  for (const s of uniq) s.cluster = uniq.filter((u) => haversineKm([u.lat, u.lon], [s.lat, s.lon]) <= 2).length;
  return { r, samples, uniq, closer };
}

/** Roads asked for when looking for the closest fuel: each is a question to the map service. */
const NEAR_TRIES = 6;
/**
 * The closest Refueling Point by road from where a day ends without fuel (Jesse, Jan 2 2027: a rider in Jacobsbaai was sent to Ysterfontein,
 * with fuel 11 km away near Vredenburg). Null when there is none within NEAR_FUEL_KM, or only across the water.
 */
async function closestFuel(end: [number, number], opts: FuelOpts): Promise<{ s: Station; km: number; all: Station[] } | null> {
  const all = (await stationsAlong([{ pt: end, km: 0 }], NEAR_FUEL_KM * 1000, opts)).filter((s) => !(opts.skipped ?? []).some((k) => near(k, s, 150))).sort((a, b) => a.offset_m - b.offset_m);
  const spots = all.filter((s, i) => !all.slice(0, i).some((o) => near(o, s, 500))).slice(0, NEAR_TRIES);
  let best: { s: Station; km: number } | null = null;
  for (const s of spots) {
    // A road is never shorter than the straight line.
    if (s.offset_m / 1000 >= (best?.km ?? NEAR_FUEL_KM)) break;
    try {
      const r = await route([{ name: "", lat: end[0], lon: end[1] }, { name: "", lat: s.lat, lon: s.lon }], null, null, true);
      if (!r.sea?.length && r.km <= NEAR_FUEL_KM && r.km < (best?.km ?? Infinity)) best = { s, km: r.km };
    } catch (e) { console.error("Road to fuel near the day's end failed", e); }
  }
  return best && { ...(best as { s: Station; km: number }), all };
}

/** The closer distance is "about": a stop or the day's end may be this much further, without a word about it. */
const SLACK_KM = 20;

/**
 * Plan fuel stops (Jesse, Dec 22: major towns and stations on the route). From each fill-up, take the best station
 * on the road between 60% of the planned refuel distance and the vehicle's maximum range (never beyond it):
 * busy places and known brands win, later is better. A station off the road is used only when nothing on the road is
 * within range, without naming the detour. Stations the rider chose are always used; skipped ones never.
 *
 * In African countries beyond the slow borders (Jesse, Dec 26) a tank is planned for closerKm instead of the usual refuel
 * distance, from the last fill-up before the border on. Where no station is that close, the bike's normal distance counts,
 * and the fill-up before that stretch says how far the next one is.
 */
export async function planFuel(places: Place[], vehicle: Vehicle, opts: FuelOpts = {}): Promise<FuelPlan> {
  const { r, samples, uniq, closer } = await stationsOnRoute(places, opts);
  // Fuel where the day ends (Jesse, Dec 23): a station within about 5 km of the end. A failed lookup is "unknown", never "no fuel".
  const end = r.line[r.line.length - 1];
  let destFuel: boolean | undefined = uniq.some((s) => s.km >= r.km - 6 && haversineKm(end, [s.lat, s.lon]) <= 5);
  if (!destFuel) {
    try { destFuel = (await stationsAlong([{ pt: end, km: r.km }], 5000, opts)).filter((s) => !(opts.skipped ?? []).some((k) => near(k, s, 150))).length > 0; }
    catch (e) { console.error("Fuel lookup at the destination failed", e); destFuel = undefined; }
  }
  const close = destFuel === false ? await closestFuel(end, opts).catch((e) => { console.error("Fuel near the day's end failed", e); return null; }) : null;
  const kmOf = (p: { lat: number; lon: number }) => samples.reduce((b, s) => (haversineKm(s.pt, [p.lat, p.lon]) < haversineKm(b.pt, [p.lat, p.lon]) ? s : b), samples[0]);
  const pins = (opts.pins ?? []).map((p) => {
    const s = kmOf(p);
    return { lat: p.lat, lon: p.lon, km: s.km, offset_m: Math.round(haversineKm(s.pt, [p.lat, p.lon]) * 1000), name: "", pinned: true };
  }).filter((p) => p.offset_m <= 3000 && !inSpot(p, opts.blocked ?? [])).sort((a, b) => a.km - b.km);

  const passedKm = Math.max(0, ...(opts.passed ?? []).map(kmOf).flatMap((s, i) => (haversineKm(s.pt, [opts.passed![i].lat, opts.passed![i].lon]) <= 2 ? [s.km] : [])));

  const stops: FuelStop[] = [];
  const warnings: string[] = [];
  const startUsed = Math.max(0, Math.min(opts.startUsed ?? 0, vehicle.max_km - 20));
  let pos = -startUsed;
  // The ride from the road to a station and back uses fuel too. It isn't shown to the rider (Jesse, Dec 25), so the
  // range has to allow for it: `back` is the way back to the road, already ridden on the new tank.
  let back = 0;
  const away = (s: { offset_m: number }) => s.offset_m / 1000;
  const gap = (s: { km: number; offset_m: number }) => s.km + away(s) - pos + back;
  const closeKm = closerKm(vehicle.refuel_km);
  // A border town just across still counts as the normal side.
  const isCloser = (a: number, b: number) => vehicle.kind === "motorcycle" && closer.some(([x, y]) => Math.min(b, y) - Math.max(a, x) > SLACK_KM / 2);
  const add = (s: Station, warn?: string) => {
    stops.push({ km: Math.round(s.km), name: s.name, lat: s.lat, lon: s.lon, offset_m: s.offset_m, gap_km: Math.round(gap(s)), warn, off_route: s.offset_m > ON_ROUTE_M, brand: s.brand });
    pos = s.km;
    back = away(s);
  };
  /** The next stop where stops are planned closer together, or undefined when the usual rules (or riding on to the end) do as well. */
  const closerStop = (): Station | undefined => {
    const pin = pins.find((p) => p.km > pos + 1);
    const from = pos, b = back;
    const ahead = uniq.filter((s) => s.km > Math.max(from + 5, passedKm) && s.km < r.km - 5 && gap(s) <= vehicle.max_km && (!pin || s.km <= pin.km));
    // A tank that stays in a normal country may last its normal distance; the last fill-up before the border counts for what follows.
    // No stop shortly before a town with fuel where the day ends.
    const worthIt = (s: Station) => destFuel === false || r.km - s.km > closeKm / 4;
    const target = (s: { km: number }) => (isCloser(from, s.km) ? closeKm : vehicle.refuel_km);
    const fits = ahead.filter((s) => gap(s) <= (isCloser(from, s.km) ? closeKm + SLACK_KM : vehicle.max_km) && s.km - from + b >= closeKm / 3 && worthIt(s));
    // Better a stop from which the next one, or the end, is close enough too.
    const goesOn = fits.filter((s) => {
      const left = r.km - s.km + away(s);
      return left <= closeKm + (destFuel === false ? 0 : SLACK_KM) || uniq.some((n) => n.km > s.km + closeKm / 3 && n.km + away(n) - s.km + away(s) <= closeKm + SLACK_KM);
    });
    const list = goesOn.length ? goesOn : fits;
    if (!list.length) {
      // Nothing close enough: the first station after that.
      const next = ahead.filter((s) => gap(s) > closeKm && worthIt(s));
      return next.find((s) => s.offset_m <= ON_ROUTE_M) ?? next[0];
    }
    const best = (l: Station[]) => l.reduce<Station | undefined>((x, s) => (x && stopScore(x, from, target(x)) >= stopScore(s, from, target(s)) ? x : s), undefined);
    const far = list.filter((s) => s.km - from + b >= target(s) * 0.6);
    return best(far.filter((s) => s.offset_m <= ON_ROUTE_M)) ?? best(far) ?? list.filter((s) => s.offset_m <= ON_ROUTE_M).pop() ?? list[list.length - 1];
  };
  for (;;) {
    const pin = pins.find((p) => p.km > pos + 1);
    if (pin && gap(pin) <= vehicle.max_km) {
      stops.push({ km: Math.round(pin.km), name: "", lat: pin.lat, lon: pin.lon, offset_m: pin.offset_m, gap_km: Math.round(gap(pin)), pinned: true, off_route: pin.offset_m > ON_ROUTE_M });
      pos = pin.km;
      back = away(pin);
      continue;
    }
    const toEnd = r.km - pos + back;
    if (toEnd <= vehicle.max_km && (!isCloser(pos, r.km) || toEnd <= (destFuel === false ? closeKm : closeKm + SLACK_KM))) break;
    if (isCloser(pos, r.km)) {
      const s = closerStop();
      if (s) { add(s); continue; }
      if (toEnd <= vehicle.max_km) break;
    }
    let reachable = uniq.filter((s) => s.km > pos + 5 && gap(s) <= vehicle.max_km && (!pin || s.km <= pin.km));
    if (pos < passedKm && reachable.some((s) => s.km > passedKm)) reachable = reachable.filter((s) => s.km > passedKm);
    // Stopping early only adds stops (Jesse, Dec 22: "I'm going to fill up at home"): look between 60% of the usual
    // refuel distance and the range first, on the road, then off it. Only if that stretch has nothing, take the
    // furthest station that can be reached.
    const window = reachable.filter((s) => s.km >= pos + vehicle.refuel_km * 0.6);
    const best = (list: Station[]) => (list.length ? list.reduce((a, b) => (stopScore(b, pos, vehicle.refuel_km) > stopScore(a, pos, vehicle.refuel_km) ? b : a)) : undefined);
    let pick: Station | undefined = best(window.filter((s) => s.offset_m <= ON_ROUTE_M)) ?? best(window)
      ?? reachable.filter((s) => s.offset_m <= ON_ROUTE_M).pop() ?? reachable[reachable.length - 1];
    let warn: string | undefined;
    if (!pick) {
      pick = uniq.find((s) => s.km > pos + 5 && gap(s) > vehicle.max_km);
      if (!pick) {
        warnings.push(`No Refueling Point found in the last ${Math.round(r.km - pos + back)} km. Carry extra fuel.`);
        break;
      }
      warn = `${Math.round(gap(pick))} km since last fill-up: beyond the ${vehicle.max_km} km range. Carry extra fuel or check for Refueling Points OSM doesn't know about.`;
      warnings.push(warn);
    }
    add(pick, warn);
  }
  // No fuel where the day ends: don't count on filling up there. Fill up at the last station before it, so the range
  // also covers the start of the next day. Unless there is fuel close to the end: then the rider fills up there, and isn't sent to a
  // town further back.
  let extra: FuelStop | undefined, fillClose = false;
  if (destFuel === false && r.km - pos > 30) {
    const before = uniq.filter((s) => s.km > pos + 5 && s.km < r.km - 5);
    const last = before.filter((s) => s.offset_m <= ON_ROUTE_M).pop() ?? before.pop();
    const reaches = (from: number, off: number) => !!close && r.km - from + off + close.km <= (isCloser(from, r.km) ? closeKm + SLACK_KM : vehicle.max_km);
    const onTheWay = !!last && r.km - last.km <= ON_THE_WAY_KM, direct = !onTheWay && reaches(pos, back);
    // Or only with one more stop on the way, which then isn't for the next day.
    fillClose = direct || (!!last && !onTheWay && reaches(last.km, away(last)));
    if (last && !direct) {
      extra = { km: Math.round(last.km), name: last.name, lat: last.lat, lon: last.lon, offset_m: last.offset_m, gap_km: Math.round(gap(last)), off_route: last.offset_m > ON_ROUTE_M, brand: last.brand, ...(fillClose ? {} : { for_next_day: true }) };
      stops.push(extra);
      pos = last.km;
      back = away(last);
    }
  }
  // Where the next fuel is further than planned for this country, the fill-up before it says so.
  let start_long_km: number | undefined;
  [...stops.map((s) => ({ km: s.km, gap: s.gap_km })), { km: Math.round(r.km), gap: destFuel === false ? 0 : Math.round(r.km - pos + back) }].forEach((n, i) => {
    const from = stops[i - 1], a = from?.km ?? 0;
    if (n.gap <= closeKm + SLACK_KM || !isCloser(a, n.km)) return;
    if (from) from.long_km = n.km - a; else start_long_km = n.km;
  });
  // Only worth saying when it is closer than a stop on the way that is for the next day.
  const other = close && !(extra?.for_next_day && r.km - extra.km + away(extra) <= close.km + 2) ? close : null;
  const names = await nameStops([...stops, ...(other ? [{ ...other.s, around: other.all }] : [])].map((s) => ({ lat: s.lat, lon: s.lon, city: s.name || undefined, ...("around" in s ? { around: s.around } : {}) })));
  stops.forEach((s, i) => (s.name = names[i]));
  const dest_near: FuelPlan["dest_near"] = other && { name: names[stops.length], lat: other.s.lat, lon: other.s.lon, km: Math.max(1, Math.round(other.km)), ...(fillClose ? { fill: true } : {}) };
  const closest = dest_near ? `The closest is ${fuelPlace(dest_near.name)}, ${dest_near.km} km away` : "";
  const endName = places[places.length - 1].name.split(",")[0];
  const dest_note = destFuel !== false ? undefined
    : dest_near?.fill ? `No fuel found in ${endName}. ${closest}: fill up there when you arrive, or before you ride on.`
    : extra ? `No fuel found at ${endName}: fill up ${where(extra.name)} (${Math.round(r.km - extra.km)} km before), so the tank also covers the start of the next day.${closest && ` ${closest}.`}`
    : `No fuel found at ${endName}, and none on the way after your last fill-up: you arrive with ${Math.round(r.km - pos + back)} km on this tank. ${closest ? `${closest}.` : "Carry extra fuel or check for fuel there."}`;
  const line = thinLine(r.line);
  // The same day without going up a long side road, only looked up when it has one. Without an answer the day is planned as usual.
  const side = await sideRoads(places, r.line, r.km, async (ps) => {
    const w = opts.calm || opts.pref ? await plainRoad(ps, opts.pref ?? null, opts.ferry ?? null, opts.fixes, opts.calm) : await route(ps, opts.route ?? null, opts.ferry ?? null, true);
    const { line: l, route_km, ride_min, tar_kmh, twisty_km, twisty_at, surface } = await facts(w, opts.fixes ?? []);
    return { line: l.filter((_, i) => i % 3 === 0 || i === l.length - 1), route_km: Math.round(route_km - (w.sea ?? []).reduce((t, [a, b]) => t + b - a, 0)), ride_min, tar_kmh, twisty_km, twisty_at, surface };
  }).catch((e) => { console.error("Side road lookup failed", e); return []; });
  return {
    route_km: Math.round(r.km),
    ...(r.min ? { ride_min: Math.round(r.min) } : {}),
    ...(r.tarKmh !== undefined ? { tar_kmh: r.tarKmh } : {}),
    ...(r.note ? { route_note: r.note } : {}),
    ...(r.alt ? { route_alt: { ...r.alt, ...(r.altLine ? await surfaces({ line: r.altLine, km: r.alt.short_km }, opts.fixes) : {}) } } : {}),
    ...(r.pref ? { pref: r.pref } : {}),
    ...(r.calm ? { calm: r.calm } : {}),
    ...(r.ferry ? { ferry: r.ferry } : {}),
    ...twisty(r.line, r.km),
    ...(await surfaces(r, opts.fixes)),
    vehicle: vehicle.name,
    refuel_km: vehicle.refuel_km,
    max_km: vehicle.max_km,
    closer_km: isCloser(0, r.km) ? closeKm : 0,
    ...(start_long_km ? { start_long_km } : {}),
    side,
    stops,
    final_gap_km: Math.round(r.km - pos + back),
    dest_fuel: destFuel ?? null,
    ...(destFuel === false ? { dest_near } : {}),
    ...(dest_note ? { dest_note } : {}),
    ...(startUsed ? { start_used: Math.round(startUsed), ...(opts.startNear ? { start_near: opts.startNear } : {}) } : {}),
    warnings,
    line,
  };
}

/** "in Mokhotlong" / "at the station 22 km from X" from a stop name ("Shell · near Mokhotlong"). */
function where(stopName: string): string {
  const t = stopName.split(" · ").pop() ?? "";
  return /^\d+ km from /.test(t) ? `at the Refueling Point ${t}` : t.startsWith("Stop") || /^(Fuel station|Refueling Point)/.test(t) ? "at the last Refueling Point before it" : `in ${t.replace(/^near /, "")}`;
}

export type StationChoice = { lat: number; lon: number; km: number; gap_km: number; offset_m: number; brand?: string; town: string; cluster: number };

/** Stations the bike can reach from a fill-up at `fromKm` (for "Choose another within reach"), best first, up to 12. */
export async function stationsInReach(places: Place[], vehicle: Vehicle, fromKm: number, opts: FuelOpts = {}): Promise<StationChoice[]> {
  const { r, uniq } = await stationsOnRoute(places, opts);
  const list = uniq.filter((s) => s.km > fromKm + 5 && s.km + s.offset_m / 1000 <= fromKm + vehicle.max_km && s.km <= r.km)
    .sort((a, b) => stopScore(b, fromKm, vehicle.refuel_km) - stopScore(a, fromKm, vehicle.refuel_km)).slice(0, 12);
  const towns = await nameStops(list.map((s) => ({ lat: s.lat, lon: s.lon, city: s.name || undefined })));
  return list.map((s, i) => ({ lat: s.lat, lon: s.lon, km: Math.round(s.km), gap_km: Math.round(s.km - fromKm), offset_m: s.offset_m, brand: s.brand, town: towns[i], cluster: s.cluster ?? 1 }))
    .sort((a, b) => a.km - b.km);
}

/** Fuel stations around a spot, nearest first, for a tip about one of them (so its own name is shown, not the town). */
export async function stationsAround(lat: number, lon: number, radiusM: number): Promise<{ lat: number; lon: number; name: string; m: number }[]> {
  const out: { lat: number; lon: number; name: string; m: number }[] = [];
  for (const s of (await stationsAlong([{ pt: [lat, lon], km: 0 }], radiusM)).sort((a, b) => a.offset_m - b.offset_m)) {
    // The map can hold the same station twice (a point and a building).
    if (!out.some((o) => near(o, s, 60))) out.push({ lat: s.lat, lon: s.lon, name: s.title || s.brand || "Refueling Point", m: s.offset_m });
  }
  return out;
}

/** Just the road and its length for a day (no fuel stops), thinned to about one point per km. */
export async function routeLine(points: Place[], fixes: Fix[] = [], pref: RoadPref | null = null, calm = false): Promise<{ line: [number, number][]; route_km: number; pref?: FuelPlan["pref"]; ride_min?: number; tar_kmh?: number | null; twisty_km?: number; twisty_at?: [number, number][]; surface?: Surface | null; sea?: boolean }> {
  return facts(await plainRoad(points, pref, null, fixes, calm), fixes);
}
async function facts(r: Routed, fixes: Fix[]) {
  return { ...(r.pref ? { pref: r.pref } : {}), line: sample(r.line, 1).map((x) => [+x.pt[0].toFixed(4), +x.pt[1].toFixed(4)] as [number, number]), route_km: Math.round(r.km), ...(r.min ? { ride_min: Math.round(r.min) } : {}), ...(r.ferry?.chosen === "ferry" ? { sea: true } : {}), ...(r.tarKmh !== undefined ? { tar_kmh: r.tarKmh } : {}), ...twisty(r.line, r.km), ...(await surfaces(r, fixes)) };
}

/** `off`: extra km from the road to the middle of a city further than 8 km from it. */
export type TownOption = { name: string; lat: number; lon: number; km: number; fuel: boolean; big?: boolean; off?: number };
/** Places to stay and to eat in a town, as far as the map knows. */
export type TownHas = { beds: number; meals: number };

/** For choosing nights: every town near a point of the road, and what each has for the night (looked up once per town). */
export function nightLookups() {
  const seen = new Map<string, Promise<TownHas | null>>();
  const count = async (t: TownOption): Promise<TownHas | null> => {
    if (!geoapifyKey()) return null;
    try {
      const [beds, meals] = await Promise.all([BEDS, MEALS].map((c) => gCountAround(c, t.lat, t.lon, 5000)));
      return { beds, meals };
    } catch (e) { console.error("Places to stay and eat lookup failed", e); return null; }
  };
  return {
    towns: (line: [number, number][], km: number, within?: number) => townsNear(line, km, true, within),
    has: (t: TownOption) => {
      const k = `${t.lat},${t.lon}`;
      if (!seen.has(k)) seen.set(k, count(t));
      return seen.get(k)!;
    },
  };
}

/** A fuel station this close to the middle of a town is in that town. */
const FUEL_NEAR_KM = 3;
/** The middle of a city can be this far from a road that only passes its suburbs. */
const CITY_KM = 15;

/**
 * Towns close to the point `targetKm` along a planned route line ([lat, lon] about every km).
 * Prefers real towns with a fuel station, a few km off the route at most. The best three, or `all` of them, best first.
 * `within`: how far before and after that point, in km.
 */
export async function townsNear(line: [number, number][], targetKm: number, all = false, within = 70): Promise<TownOption[]> {
  const samples = sample(line, 1);
  const window = samples.filter((s) => Math.abs(s.km - targetKm) <= within);
  if (!window.length) return [];
  const lats = window.map((s) => s.pt[0]);
  const lons = window.map((s) => s.pt[1]);
  const bb = [Math.min(...lats) - 0.1, Math.min(...lons) - 0.1, Math.max(...lats) + 0.1, Math.max(...lons) + 0.1].map((x) => x.toFixed(4)).join(",");
  const q = `[out:json][timeout:25];(node[place~"^(city|town|village)$"](${bb});node[amenity=fuel](${bb});way[amenity=fuel](${bb}););out center tags;`;
  {
    let els: OverpassEl[] | null = null;
    if (geoapifyKey()) {
      try {
        const box: [number, number, number, number] = [Math.min(...lats) - 0.1, Math.min(...lons) - 0.1, Math.max(...lats) + 0.1, Math.max(...lons) + 0.1];
        const towns = await gPlacesInBox(TOWNS, box);
        const fuelPts = await gPlacesInBox(FUEL, box);
        els = [
          ...towns.filter((t) => t.name && !isMunicipality(t.name)).map((t) => ({ lat: t.lat, lon: t.lon, tags: { name: t.name!, place: (t.categories ?? []).includes("populated_place.village") ? "village" : "town" } })),
          ...fuelPts.map((f) => ({ lat: f.lat, lon: f.lon, tags: { amenity: "fuel" } })),
        ];
      } catch (e) { console.error("Geoapify towns near failed, using Overpass", e); els = null; }
    }
    if (!els) els = await overpassAny(q, "map");
    const fuel = els.filter((e) => e.tags?.amenity === "fuel").map((e) => [e.lat ?? e.center?.lat, e.lon ?? e.center?.lon] as [number, number]).filter(([a, b]) => a != null && b != null);
    const fuelNear = (p: [number, number]) => fuel.some((f) => haversineKm(p, f) <= FUEL_NEAR_KM);
    const toRoad = (p: [number, number]) => window.reduce((b, s) => { const d = haversineKm(p, s.pt); return d < b.d ? { km: s.km, d } : b; }, { km: 0, d: Infinity });
    const places = els.flatMap((el) => (el.tags?.place && el.tags.name && el.lat != null && el.lon != null
      ? [{ name: familiar(el.tags["name:en"] || el.tags.name, { lat: el.lat, lon: el.lon }), lat: el.lat, lon: el.lon, big: el.tags.place !== "village" }] : []));
    const out: (TownOption & { score: number })[] = [];
    const cities = new Map<string, City & { fuel: boolean }>();
    const add = (t: City & { big: boolean }, best: { km: number; d: number }, hasFuel: boolean, off = 0) => out.push({
      name: t.name, lat: t.lat, lon: t.lon, km: Math.round(best.km), fuel: hasFuel, big: t.big, ...(off ? { off } : {}),
      score: Math.abs(best.km - targetKm) + (hasFuel ? 0 : 40) + (t.big ? 0 : 15) + best.d,
    });
    const onRoad = places.filter((p) => toRoad([p.lat, p.lon]).d <= 8), alone = new Set(withoutNeighbours(onRoad, fuel, FUEL_NEAR_KM));
    for (const p of onRoad) {
      const best = toRoad([p.lat, p.lon]);
      const hasFuel = fuelNear([p.lat, p.lon]), city = cityOf(p);
      // A suburb stands for its city: the city itself is offered, once (Jesse, Dec 26).
      if (city) cities.set(city.name, { ...city, fuel: hasFuel || !!cities.get(city.name)?.fuel });
      else if (alone.has(p) && (p.big || !nearestTown(p, places))) add(p, best, hasFuel);
    }
    const first = samples[0].km, last = samples[samples.length - 1].km;
    for (const c of cities.values()) {
      const best = toRoad([c.lat, c.lon]);
      // The road passes the city nearest somewhere outside this stretch: another stretch offers it.
      const cut = (best.km === window[0].km && best.km > first) || (best.km === window[window.length - 1].km && best.km < last);
      if (best.d <= CITY_KM && !cut) add({ ...c, big: true }, best, c.fuel || fuelNear([c.lat, c.lon]), best.d > 8 ? Math.round(best.d) : 0);
    }
    const seen = new Set<string>();
    return out.sort((a, b) => a.score - b.score).filter((t) => !seen.has(t.name) && !!seen.add(t.name)).slice(0, all ? 30 : 3)
      .map(({ score: _score, ...t }) => t);
  }
}
