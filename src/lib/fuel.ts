import { fetchJson } from "./http";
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

const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

async function stationsAlong(samples: { pt: [number, number]; km: number }[], radiusM: number): Promise<Station[]> {
  const poly = samples.map((s) => `${s.pt[0].toFixed(4)},${s.pt[1].toFixed(4)}`).join(",");
  const q = `[out:json][timeout:60];(node[amenity=fuel](around:${radiusM},${poly});way[amenity=fuel](around:${radiusM},${poly}););out center tags;`;
  let lastErr: Error | null = null;
  for (const endpoint of OVERPASS) {
    try {
      const j = await fetchJson<{ elements: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] }>(endpoint, {
        method: "POST",
        body: new URLSearchParams({ data: q }),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        timeoutMs: 60000,
      });
      const out: Station[] = [];
      for (const el of j.elements) {
        const lat = el.lat ?? el.center?.lat;
        const lon = el.lon ?? el.center?.lon;
        if (lat == null || lon == null) continue;
        let best = { km: 0, d: Infinity };
        for (const s of samples) {
          const d = haversineKm([lat, lon], s.pt);
          if (d < best.d) best = { km: s.km, d };
        }
        const t = el.tags ?? {};
        const name = [t.brand || t.name || "Fuel station", t.brand && t.name && t.name !== t.brand ? t.name : "", t["addr:city"] || ""]
          .filter(Boolean)
          .join(" · ");
        out.push({ name, lat, lon, km: best.km, offset_m: Math.round(best.d * 1000) });
      }
      return out.sort((a, b) => a.km - b.km);
    } catch (e) {
      lastErr = e as Error;
    }
  }
  throw lastErr ?? new Error("fuel station lookup failed");
}

/**
 * Plan fuel stops: from each fill-up, take the furthest station at or before the planned refuel distance.
 * If there is none, take the first one after it, but never beyond the vehicle's maximum range.
 */
export async function planFuel(places: Place[], vehicle: Vehicle): Promise<FuelPlan> {
  const r = await route(places);
  const samples = sample(r.line, 2);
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
