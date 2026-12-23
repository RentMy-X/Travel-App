/**
 * Geoapify (paid map service, free tier for now): routes, place search, town names, fuel stations, map tiles.
 * Every function here throws when Geoapify can't answer; callers fall back to the free public services.
 * The key lives only on the server (GEOAPIFY_API_KEY); map tiles go through /api/tile so it never reaches the browser.
 */
import { fetchJson } from "./http";
import type { Place } from "./types";
import { bestName, familiar, isMunicipality, region } from "./names";

export const geoapifyKey = () => process.env.GEOAPIFY_API_KEY?.trim() || "";
const API = "https://api.geoapify.com";

function url(path: string, params: Record<string, string | number>): string {
  const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), apiKey: geoapifyKey() });
  return `${API}${path}?${q}`;
}

/** Motorcycle route through the given places. Returns [lat, lon] points and km. */
export async function gRoute(points: Place[]): Promise<{ line: [number, number][]; km: number }> {
  const j = await fetchJson<{ features: { geometry: { type: string; coordinates: [number, number][][] }; properties: { distance: number } }[] }>(
    url("/v1/routing", { waypoints: points.map((p) => `${p.lat},${p.lon}`).join("|"), mode: "motorcycle" }),
    { timeoutMs: 20000 },
  );
  const f = j.features?.[0];
  if (!f) throw new Error("Geoapify found no route between these places");
  const line = f.geometry.coordinates.flat().map(([lon, lat]) => [lat, lon] as [number, number]);
  return { line, km: f.properties.distance / 1000 };
}

type PlaceFeature = { properties: { name?: string; city?: string; town?: string; village?: string; lat: number; lon: number; categories?: string[]; datasource?: { raw?: Record<string, unknown> }; name_international?: Record<string, string> } };

/** Points of the given Geoapify categories inside a box (south, west, north, east). Up to 500. */
export async function gPlacesInBox(categories: string, box: [number, number, number, number]): Promise<PlaceFeature["properties"][]> {
  const [s, w, n, e] = box;
  const j = await fetchJson<{ features: PlaceFeature[] }>(
    url("/v2/places", { categories, filter: `rect:${w.toFixed(4)},${s.toFixed(4)},${e.toFixed(4)},${n.toFixed(4)}`, limit: 500, lang: "en" }),
    { timeoutMs: 15000 },
  );
  // English, then Afrikaans names where the map data has them (Jesse, Dec 22: the local names are often unfamiliar).
  return (j.features ?? []).map((f) => ({ ...f.properties, name: bestName(f.properties) }));
}

export const FUEL = "service.vehicle.fuel";
export const TOWNS = "populated_place.city,populated_place.town,populated_place.village";

/** Towns and villages around a point (radius in metres). */
export async function gTownsAround(lat: number, lon: number, radiusM: number): Promise<{ name: string; lat: number; lon: number; big: boolean }[]> {
  const j = await fetchJson<{ features: PlaceFeature[] }>(
    url("/v2/places", { categories: TOWNS, filter: `circle:${lon},${lat},${radiusM}`, bias: `proximity:${lon},${lat}`, limit: 30, lang: "en" }),
    { timeoutMs: 12000 },
  );
  return (j.features ?? [])
    .map((f) => f.properties)
    .map((p) => ({ ...p, name: bestName(p) }))
    .filter((p) => p.name && !isMunicipality(p.name))
    .map((p) => ({ name: familiar(p.name!), lat: p.lat, lon: p.lon, big: !(p.categories ?? []).includes("populated_place.village") }));
}

type GeoResult = {
  name?: string; formatted?: string; city?: string; town?: string; village?: string; suburb?: string; county?: string; state?: string; country?: string;
  lat: number; lon: number; result_type?: string; category?: string; datasource?: { raw?: Record<string, unknown> }; name_international?: Record<string, string>;
};
// Geoapify's "city" is sometimes the municipality (for example "Umsobomvu" for Colesberg): never show that as the town.
const townOf = (r: GeoResult) => [r.town, r.village, r.city, r.suburb].find((x) => x && !isMunicipality(x)) ?? "";

const STAY: Record<string, string> = {
  "accommodation.hotel": "Hotel", "accommodation.guest_house": "Guest house", "accommodation.motel": "Motel", "accommodation.hostel": "Backpackers",
  "accommodation.chalet": "Chalets", "accommodation.apartment": "Self-catering", "accommodation.hut": "Hut",
  "camping.camp_site": "Camp site", "camping.caravan_site": "Caravan park", "camping": "Camp site", "accommodation": "Place to stay", "leisure.resort": "Resort",
};

/** Place search: towns down to hamlets and farms, plus places to stay, favouring places near `near`. */
export async function gSearch(q: string, near: [number, number]): Promise<Place[]> {
  const j = await fetchJson<{ results: GeoResult[] }>(
    url("/v1/geocode/search", { text: q, format: "json", limit: 10, lang: "en", bias: `proximity:${near[1]},${near[0]}` }),
    { timeoutMs: 8000 },
  );
  const out: Place[] = [];
  for (const r of j.results ?? []) {
    if (["street", "postcode", "building"].includes(r.result_type ?? "")) continue;
    const cat = r.category ?? "";
    const kind = STAY[cat] ?? STAY[cat.split(".")[0]] ?? "";
    const base = [bestName(r), townOf(r), r.formatted?.split(",")[0]].find((x) => x && !isMunicipality(x)) || "";
    if (!base) continue;
    const town = townOf(r);
    const label = [base, kind, town && town !== base ? town : "", ...region(base, r.state, r.country)].filter(Boolean).join(", ");
    out.push({ name: label, lat: +r.lat.toFixed(5), lon: +r.lon.toFixed(5) });
  }
  return out;
}

/** The town a point is in, or the nearest one. */
export async function gReverse(lat: number, lon: number): Promise<{ name: string; lat: number; lon: number; big: boolean }[]> {
  const j = await fetchJson<{ results: GeoResult[] }>(url("/v1/geocode/reverse", { lat, lon, type: "city", format: "json", lang: "en" }), { timeoutMs: 8000 });
  return (j.results ?? []).flatMap((r) => {
    const name = townOf(r) || (r.name && !isMunicipality(r.name) ? bestName(r) : "");
    return name ? [{ name: familiar(name), lat: r.lat, lon: r.lon, big: !!r.city && !r.town && !r.village }] : [];
  });
}

/** Map tile URL (server side only: it carries the key). */
export function gTileUrl(z: number, x: number, y: number, retina = false): string {
  return `https://maps.geoapify.com/v1/tile/osm-bright/${z}/${x}/${y}${retina ? "@2x" : ""}.png?apiKey=${encodeURIComponent(geoapifyKey())}`;
}

/** Which map service the app is using, for Settings. One tiny geocoding request checks the key; the key itself is never shown. */
export async function mapServiceStatus(): Promise<string> {
  if (!geoapifyKey()) return "free servers (no Geoapify key found)";
  try {
    const r = await fetch(url("/v1/geocode/search", { text: "Bloemfontein", limit: 1 }), { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (r.status === 401 || r.status === 403) return "free servers (Geoapify key not accepted)";
    if (!r.ok) return `Geoapify (key found, but Geoapify answered with error ${r.status} just now)`;
    return "Geoapify";
  } catch {
    return "Geoapify (key found, but Geoapify could not be reached just now)";
  }
}
