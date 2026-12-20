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
async function overpass(endpoint: string, q: string): Promise<OverpassEl[]> {
  const res = await fetch(endpoint, {
    method: "POST",
    body: new URLSearchParams({ data: q }),
    headers: { "User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    signal: AbortSignal.timeout(25000),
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

/** Fuel stations within `radiusM` of the route. Queries small boxes along the route, then filters by distance. */
async function stationsAlong(samples: { pt: [number, number]; km: number }[], radiusM: number): Promise<Station[]> {
  const pad = radiusM / 111000 + 0.005;
  const boxes: string[] = [];
  const towns: string[] = [];
  for (let i = 0; i < samples.length; i += 25) {
    const chunk = samples.slice(i, i + 26);
    const lats = chunk.map((c) => c.pt[0]);
    const lons = chunk.map((c) => c.pt[1]);
    const bb = [Math.min(...lats) - pad, Math.min(...lons) - pad, Math.max(...lats) + pad, Math.max(...lons) + pad].map((x) => x.toFixed(4)).join(",");
    boxes.push(`node[amenity=fuel](${bb});way[amenity=fuel](${bb});`);
    // Towns too, so each station can say which town it's in or near.
    towns.push(`node[place~"^(city|town|village)$"](${(+bb.split(",")[0] - 0.1).toFixed(4)},${(+bb.split(",")[1] - 0.1).toFixed(4)},${(+bb.split(",")[2] + 0.1).toFixed(4)},${(+bb.split(",")[3] + 0.1).toFixed(4)});`);
  }
  const q = `[out:json][timeout:25];(${boxes.join("")}${towns.join("")});out center tags;`;
  const errors: string[] = [];
  for (const endpoint of OVERPASS) {
    let els: OverpassEl[];
    try {
      els = await overpass(endpoint, q);
    } catch (e) {
      errors.push((e as Error).message);
      continue;
    }
    const places = els
      .filter((el) => el.tags?.place && el.tags.name && el.lat != null)
      .map((el) => ({ name: el.tags!["name:en"] || el.tags!.name, lat: el.lat!, lon: el.lon!, big: el.tags!.place !== "village" }));
    const townOf = (lat: number, lon: number, city?: string): string => {
      if (city) return city;
      let best: { name: string; score: number; d: number } | null = null;
      for (const p of places) {
        const d = haversineKm([lat, lon], [p.lat, p.lon]);
        const score = d * (p.big ? 0.6 : 1); // prefer a real town over a nearby hamlet
        if (!best || score < best.score) best = { name: p.name, score, d };
      }
      if (!best) return "";
      const km = Math.round(best.d);
      return km <= 3 ? best.name : `near ${best.name} (${km} km)`;
    };
    const out: Station[] = [];
    for (const el of els) {
      if (el.tags?.place) continue;
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (lat == null || lon == null) continue;
      let best = { km: 0, d: Infinity };
      for (const s of samples) {
        const d = haversineKm([lat, lon], s.pt);
        if (d < best.d) best = { km: s.km, d };
      }
      if (best.d * 1000 > radiusM) continue;
      const t = el.tags ?? {};
      // Only the town is shown: station names change and the Map button finds the exact spot.
      const name = townOf(lat, lon, t["addr:city"]) || "Fuel station (town unknown)";
      out.push({ name, lat, lon, km: best.km, offset_m: Math.round(best.d * 1000) });
    }
    return out.sort((a, b) => a.km - b.km);
  }
  throw new Error(`all fuel station servers are busy right now (${errors[0] ?? "no answer"})`);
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
  const errors: string[] = [];
  for (const endpoint of OVERPASS) {
    let els: OverpassEl[];
    try {
      els = await overpass(endpoint, q);
    } catch (e) {
      errors.push((e as Error).message);
      continue;
    }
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
  throw new Error(`all map servers are busy right now (${errors[0] ?? "no answer"})`);
}
