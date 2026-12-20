import { fetchJson, USER_AGENT } from "./http";
import { haversineKm } from "./geo";
import type { FuelPlan, FuelStop, Place, Vehicle } from "./types";

type Station = { name: string; lat: number; lon: number; km: number; offset_m: number };

/** Driving route via the public OSRM server (OpenStreetMap data). Returns [lat, lon] points. */
async function route(points: Place[]): Promise<{ line: [number, number][]; km: number }> {
  const coords = points.map((p) => `${p.lon},${p.lat}`).join(";");
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`;
  const j = await fetchJson<{ code: string; routes: { distance: number; geometry: { coordinates: [number, number][] } }[] }>(url, { timeoutMs: 20000 });
  if (j.code !== "Ok" || !j.routes.length) throw new Error("no driving route found between these places");
  return { line: j.routes[0].geometry.coordinates.map(([lon, lat]) => [lat, lon]), km: j.routes[0].distance / 1000 };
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
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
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

/** Name of the town a point is in, or "near X (N km)". Prefers real towns over a nearby hamlet. */
function townName(places: { name: string; lat: number; lon: number; big: boolean }[], lat: number, lon: number): string {
  let best: { name: string; score: number; d: number } | null = null;
  for (const p of places) {
    const d = haversineKm([lat, lon], [p.lat, p.lon]);
    const score = d * (p.big ? 0.6 : 1);
    if (!best || score < best.score) best = { name: p.name, score, d };
  }
  if (!best) return "";
  const km = Math.round(best.d);
  return km <= 3 ? best.name : `near ${best.name} (${km} km)`;
}

/** Town names for the chosen fuel stops: one small query around just those points. Never throws. */
async function nameStops(stops: { lat: number; lon: number; city?: string }[]): Promise<string[]> {
  const todo = stops.filter((s) => !s.city);
  let places: { name: string; lat: number; lon: number; big: boolean }[] = [];
  if (todo.length) {
    const q = `[out:json][timeout:20];(${todo.map((s) => `node[place~"^(city|town|village)$"](around:25000,${s.lat.toFixed(4)},${s.lon.toFixed(4)});`).join("")});out tags;`;
    try {
      places = (await overpassAny(q, "map", 15000))
        .filter((el) => el.tags?.name && el.lat != null)
        .map((el) => ({ name: el.tags!["name:en"] || el.tags!.name, lat: el.lat!, lon: el.lon!, big: el.tags!.place !== "village" }));
    } catch {
      /* names are nice to have */
    }
  }
  return stops.map((s) => s.city || townName(places, s.lat, s.lon) || "Fuel station (town unknown)");
}

/** Fuel stations within `radiusM` of the route. Queries small boxes along the route, then filters by distance. */
async function stationsAlong(samples: { pt: [number, number]; km: number }[], radiusM: number): Promise<Station[]> {
  const pad = radiusM / 111000 + 0.005;
  const boxes: string[] = [];
  for (let i = 0; i < samples.length; i += 25) {
    const chunk = samples.slice(i, i + 26);
    const lats = chunk.map((c) => c.pt[0]);
    const lons = chunk.map((c) => c.pt[1]);
    const bb = [Math.min(...lats) - pad, Math.min(...lons) - pad, Math.max(...lats) + pad, Math.max(...lons) + pad].map((x) => x.toFixed(4)).join(",");
    boxes.push(`node[amenity=fuel](${bb});way[amenity=fuel](${bb});`);
  }
  const els = await overpassAny(`[out:json][timeout:40];(${boxes.join("")});out center tags;`, "fuel station");
  const out: Station[] = [];
  for (const el of els) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) continue;
    let best = { km: 0, d: Infinity };
    for (const s of samples) {
      const d = haversineKm([lat, lon], s.pt);
      if (d < best.d) best = { km: s.km, d };
    }
    if (best.d * 1000 > radiusM) continue;
    // Only the town is shown (filled in later for the chosen stops); the Map button finds the exact spot.
    out.push({ name: el.tags?.["addr:city"] ?? "", lat, lon, km: best.km, offset_m: Math.round(best.d * 1000) });
  }
  return out.sort((a, b) => a.km - b.km);
}

/**
 * Plan fuel stops: from each fill-up, take the furthest station at or before the planned refuel distance.
 * If there is none, take the first one after it, but never beyond the vehicle's maximum range.
 */
export async function planFuel(places: Place[], vehicle: Vehicle): Promise<FuelPlan> {
  const r = await route(places);
  const samples = sample(r.line, 1);
  const stations = await stationsAlong(samples, 1500);
  // Merge stations at the same spot (both sides of the road, or a node and a way).
  const uniq: Station[] = [];
  for (const s of stations) if (!uniq.some((u) => Math.abs(u.km - s.km) < 0.3 && haversineKm([u.lat, u.lon], [s.lat, s.lon]) < 0.4)) uniq.push(s);

  const stops: FuelStop[] = [];
  const warnings: string[] = [];
  let pos = 0;
  while (r.km - pos > vehicle.max_km) {
    const reachable = uniq.filter((s) => s.km > pos + 5 && s.km <= pos + vehicle.max_km);
    let pick: Station | undefined = [...reachable].reverse().find((s) => s.km <= pos + vehicle.refuel_km) ?? reachable[0];
    let warn: string | undefined;
    if (!pick) {
      pick = uniq.find((s) => s.km > pos + vehicle.max_km);
      if (!pick) {
        warnings.push(`No fuel station found in the last ${Math.round(r.km - pos)} km. Carry extra fuel.`);
        break;
      }
      warn = `${Math.round(pick.km - pos)} km since last fill-up: beyond the ${vehicle.max_km} km range. Carry extra fuel or check for stations OSM doesn't know about.`;
      warnings.push(warn);
    }
    stops.push({ km: Math.round(pick.km), name: pick.name, lat: pick.lat, lon: pick.lon, offset_m: pick.offset_m, gap_km: Math.round(pick.km - pos), warn });
    pos = pick.km;
  }
  const names = await nameStops(stops.map((s) => ({ lat: s.lat, lon: s.lon, city: s.name || undefined })));
  stops.forEach((s, i) => (s.name = names[i]));
  // Thin the line for storage (about every 1 km).
  const line = sample(r.line, 1).map((s) => [+s.pt[0].toFixed(4), +s.pt[1].toFixed(4)] as [number, number]);
  return {
    route_km: Math.round(r.km),
    vehicle: vehicle.name,
    refuel_km: vehicle.refuel_km,
    max_km: vehicle.max_km,
    stops,
    final_gap_km: Math.round(r.km - pos),
    warnings,
    line,
  };
}

export type TownOption = { name: string; lat: number; lon: number; km: number; fuel: boolean };

/**
 * Towns close to the point `targetKm` along a planned route line ([lat, lon] about every km).
 * Prefers real towns with a fuel station, a few km off the route at most.
 */
export async function townsNear(line: [number, number][], targetKm: number): Promise<TownOption[]> {
  const samples = sample(line, 1);
  const window = samples.filter((s) => Math.abs(s.km - targetKm) <= 70);
  if (!window.length) return [];
  const lats = window.map((s) => s.pt[0]);
  const lons = window.map((s) => s.pt[1]);
  const bb = [Math.min(...lats) - 0.1, Math.min(...lons) - 0.1, Math.max(...lats) + 0.1, Math.max(...lons) + 0.1].map((x) => x.toFixed(4)).join(",");
  const q = `[out:json][timeout:25];(node[place~"^(city|town|village)$"](${bb});node[amenity=fuel](${bb});way[amenity=fuel](${bb}););out center tags;`;
  {
    const els = await overpassAny(q, "map");
    const fuel = els.filter((e) => e.tags?.amenity === "fuel").map((e) => [e.lat ?? e.center?.lat, e.lon ?? e.center?.lon] as [number, number]).filter(([a, b]) => a != null && b != null);
    const out: (TownOption & { score: number })[] = [];
    for (const el of els) {
      if (!el.tags?.place || !el.tags.name || el.lat == null || el.lon == null) continue;
      const pt: [number, number] = [el.lat, el.lon];
      let best = { km: 0, d: Infinity };
      for (const s of window) {
        const d = haversineKm(pt, s.pt);
        if (d < best.d) best = { km: s.km, d };
      }
      if (best.d > 8) continue;
      const hasFuel = fuel.some((f) => haversineKm(pt, f) <= 3);
      const score = Math.abs(best.km - targetKm) + (hasFuel ? 0 : 40) + (el.tags.place === "village" ? 15 : 0) + best.d;
      out.push({ name: el.tags["name:en"] || el.tags.name, lat: el.lat, lon: el.lon, km: Math.round(best.km), fuel: hasFuel, score });
    }
    const seen = new Set<string>();
    return out.sort((a, b) => a.score - b.score).filter((t) => !seen.has(t.name) && !!seen.add(t.name)).slice(0, 3)
      .map(({ score: _score, ...t }) => t);
  }
}
