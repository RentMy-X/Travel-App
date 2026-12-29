/**
 * Geoapify (paid map service, free tier for now): routes, place search, town names, fuel stations, map tiles.
 * Every function here throws when Geoapify can't answer; callers fall back to the free public services.
 * The key lives only on the server (GEOAPIFY_API_KEY); map tiles go through /api/tile so it never reaches the browser.
 */
import { fetchJson } from "./http";
import type { Place } from "./types";
import { cityOf, townsOnly } from "./cities";
import { haversineKm } from "./geo";
import { bestName, familiar, isMunicipality, region } from "./names";

export const geoapifyKey = () => process.env.GEOAPIFY_API_KEY?.trim() || "";
const API = "https://api.geoapify.com";

function url(path: string, params: Record<string, string | number>): string {
  const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), apiKey: geoapifyKey() });
  return `${API}${path}?${q}`;
}

/** Ferry crossings on a route: where they are on the line (point indexes), their km, minutes and Geoapify's text. */
export type FerryPart = { from: number; to: number; km: number; min: number; text?: string };

/**
 * Motorcycle route through the given places. Returns [lat, lon] points, km, riding minutes (without ferries), and its ferry crossings (Geoapify marks
 * each step that is a ferry). With avoidFerries, Geoapify takes another way where there is one (Jesse, Dec 24).
 * "calm" stays off motorways where another road goes there (Jesse, Dec 27). Geoapify can't do that for motorcycles, only for cars, so it is a
 * car's route: https://apidocs.geoapify.com/docs/routing/ (avoid).
 */
export async function gRoute(points: Place[], avoidFerries = false, type?: "short" | "calm"): Promise<{ line: [number, number][]; km: number; min?: number; ferries: FerryPart[] }> {
  type Step = { from_index: number; to_index: number; distance: number; time: number; ferry?: boolean; instruction?: { text?: string; type?: string } };
  const j = await fetchJson<{ features: { geometry: { type: string; coordinates: [number, number][][] }; properties: { distance: number; time?: number; legs?: { steps?: Step[] }[] } }[] }>(
    url("/v1/routing", { waypoints: points.map((p) => `${p.lat},${p.lon}`).join("|"), ...(type === "calm" ? { mode: "drive", avoid: "highways|ferries" } : { mode: "motorcycle", ...(avoidFerries ? { avoid: "ferries" } : {}), ...(type ? { type } : {}) }) }),
    { timeoutMs: 20000 },
  );
  const f = j.features?.[0];
  if (!f) throw new Error("Geoapify found no route between these places");
  const line = f.geometry.coordinates.flat().map(([lon, lat]) => [lat, lon] as [number, number]);
  // Step indexes count from the start of their own leg; the line joins the legs' points one after the other.
  const ferries: FerryPart[] = [];
  let offset = 0;
  (f.properties.legs ?? []).forEach((leg, i) => {
    for (const s of leg.steps ?? []) {
      if (!s.ferry && s.instruction?.type !== "FerryEnter") continue;
      const part = { from: offset + s.from_index, to: offset + s.to_index, km: s.distance / 1000, min: Math.round(s.time / 60), text: s.instruction?.text };
      const last = ferries[ferries.length - 1];
      if (last && last.to >= part.from) { last.to = part.to; last.km += part.km; last.min += part.min; } else ferries.push(part);
    }
    offset += f.geometry.coordinates[i]?.length ?? 0;
  });
  const min = (f.properties.time ?? 0) / 60 - ferries.reduce((a, x) => a + x.min, 0);
  return { line, km: f.properties.distance / 1000, ...(min > 0 ? { min } : {}), ferries: ferries.filter((x) => x.km > 0.3) };
}

/**
 * The real road under a line of at most 1,000 points, riding in that direction, as [lat, lon] points:
 * https://apidocs.geoapify.com/docs/map-matching/ (1 credit per 100 points).
 */
export async function gMatch(line: [number, number][]): Promise<[number, number][]> {
  const j = await fetchJson<{ features?: { geometry: { coordinates: [number, number][][] } }[] }>(url("/v1/mapmatching", {}), {
    method: "POST", headers: { "Content-Type": "application/json" }, timeoutMs: 25000,
    body: JSON.stringify({ mode: "motorcycle", waypoints: line.map(([lat, lon]) => ({ location: [lon, lat] })) }),
  });
  const road = (j.features?.[0]?.geometry.coordinates ?? []).flat().map(([lon, lat]) => [lat, lon] as [number, number]);
  if (road.length < 2) throw new Error("Geoapify found no road under this line");
  return road;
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

/** Towns and villages around a point (radius in metres); a suburb goes by its city's name. */
export async function gTownsAround(lat: number, lon: number, radiusM: number): Promise<{ name: string; lat: number; lon: number; big: boolean }[]> {
  const j = await fetchJson<{ features: PlaceFeature[] }>(
    url("/v2/places", { categories: TOWNS, filter: `circle:${lon},${lat},${radiusM}`, bias: `proximity:${lon},${lat}`, limit: 30, lang: "en" }),
    { timeoutMs: 12000 },
  );
  return townsOnly((j.features ?? [])
    .map((f) => f.properties)
    .map((p) => ({ ...p, name: bestName(p) }))
    .filter((p) => p.name && !isMunicipality(p.name))
    .map((p) => ({ name: familiar(p.name!, p), lat: p.lat, lon: p.lon, big: !(p.categories ?? []).includes("populated_place.village") })));
}

export const BEDS = "accommodation";
export const MEALS = "catering.restaurant,catering.fast_food,catering.cafe";
/** How many places of these categories the map knows around a point (counts to 10). */
export async function gCountAround(categories: string, lat: number, lon: number, radiusM: number): Promise<number> {
  const j = await fetchJson<{ features: PlaceFeature[] }>(
    url("/v2/places", { categories, filter: `circle:${lon},${lat},${radiusM}`, limit: 10, lang: "en" }),
    { timeoutMs: 12000 },
  );
  return (j.features ?? []).length;
}

/** Things a rider may remember a spot by, nearest first: fuel, food, shops, places to stay. */
export async function gThingsAround(lat: number, lon: number, radiusM: number): Promise<{ name: string; kind: string; lat: number; lon: number }[]> {
  const j = await fetchJson<{ features: PlaceFeature[] }>(
    url("/v2/places", { categories: [FUEL, "catering", "accommodation", "commercial.supermarket", "tourism.sights"].join(","), filter: `circle:${lon},${lat},${radiusM}`, bias: `proximity:${lon},${lat}`, limit: 20, lang: "en" }),
    { timeoutMs: 12000 },
  );
  const KIND: [string, string][] = [["service.vehicle", "Fuel"], ["catering", "Food"], ["accommodation", "Place to stay"], ["commercial", "Shop"], ["tourism", "Sight"]];
  return (j.features ?? []).flatMap(({ properties: p }) => {
    const kind = KIND.find(([c]) => (p.categories ?? []).some((x) => x.startsWith(c)))?.[1];
    return kind ? [{ name: bestName(p) || "", kind, lat: p.lat, lon: p.lon }] : [];
  });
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

/** Whole areas, not places to ride to. The map service puts them at their middle, often far from the city they are named after. */
const AREAS = new Set(["county", "state", "country"]);
/** A city this close to the middle of an area with its name is the city the area is named after. */
const AREA_KM = 400;

/**
 * Place search: towns down to hamlets and farms, plus places to stay. Closest to `near` first (Jesse, Dec 25: "Linden"
 * from Clarens must give Linden, Randburg, not a Linden in the USA): places within 400 km are asked for separately, so
 * a suburb nearby isn't crowded out by bigger places far away, then the rest; far-away places stay lower in the list.
 * Never a province, state or country (Jesse, Dec 28: "Siena" gave the middle of the province, 19 km from the city, under the same
 * label). Where the service gives only the area, it is asked once more for the city with that name.
 */
export async function gSearch(q: string, near: [number, number]): Promise<Place[]> {
  const ask = async (extra: Record<string, string>) => (await fetchJson<{ results: GeoResult[] }>(
    url("/v1/geocode/search", { text: q, format: "json", limit: 10, lang: "en", bias: `proximity:${near[1]},${near[0]}`, ...extra }),
    { timeoutMs: 8000 },
  )).results ?? [];
  let nearby: GeoResult[] = [];
  try { nearby = await ask({ filter: `circle:${near[1]},${near[0]},400000` }); } catch (e) { console.error("Nearby place search failed", e); }
  const world = await ask({}), isArea = (r: GeoResult) => AREAS.has(r.result_type ?? "");
  const kindOf = (r: GeoResult) => STAY[r.category ?? ""] ?? STAY[(r.category ?? "").split(".")[0]] ?? "";
  const baseOf = (r: GeoResult) => [bestName(r), townOf(r), r.formatted?.split(",")[0]].find((x) => x && !isMunicipality(x)) || "";
  const all = [...nearby, ...world].filter((r) => !isArea(r));
  const cityFound = (area: GeoResult) => all.some((r) => !kindOf(r) && !["street", "postcode", "building", "amenity"].includes(r.result_type ?? "")
    && baseOf(r) === baseOf(area) && haversineKm([r.lat, r.lon], [area.lat, area.lon]) < AREA_KM);
  // Only the best area of each answer: those further down are hardly what the rider typed.
  const alone = [nearby.find(isArea), world.find(isArea)]
    .filter((r, i, both): r is GeoResult => !!r && !cityFound(r) && !(i && both[0]?.lat === r.lat && both[0]?.lon === r.lon));
  const cities = await Promise.allSettled(alone.map((r) => ask({ text: r.formatted ?? q, type: "city", bias: `proximity:${r.lon},${r.lat}` })));
  for (const c of cities) {
    // A city that is a state of its own (Berlin) may still be called a state here.
    if (c.status === "fulfilled") all.push(...c.value.filter((r) => r.result_type !== "county"));
    else console.error("Search for the city of an area failed", c.reason);
  }
  const out: Place[] = [];
  for (const r of all) {
    if (["street", "postcode", "building"].includes(r.result_type ?? "")) continue;
    const kind = kindOf(r), base = baseOf(r);
    if (!base) continue;
    const town = townOf(r);
    const label = [base, kind, town && town !== base ? town : "", ...region(base, r.state, r.country)].filter(Boolean).join(", ");
    if (out.some((o) => o.name === label || (Math.abs(o.lat - r.lat) < 0.01 && Math.abs(o.lon - r.lon) < 0.01))) continue;
    out.push({ name: label, lat: +r.lat.toFixed(5), lon: +r.lon.toFixed(5) });
  }
  const d = (p: Place) => (p.lat - near[0]) ** 2 + ((p.lon - near[1]) * Math.cos((near[0] * Math.PI) / 180)) ** 2;
  return out.sort((a, b) => d(a) - d(b)).slice(0, 12);
}

/** The town a point is in, or the nearest one. */
export async function gReverse(lat: number, lon: number): Promise<{ name: string; lat: number; lon: number; big: boolean }[]> {
  const j = await fetchJson<{ results: GeoResult[] }>(url("/v1/geocode/reverse", { lat, lon, type: "city", format: "json", lang: "en" }), { timeoutMs: 8000 });
  return (j.results ?? []).flatMap((r) => {
    const name = townOf(r) || (r.name && !isMunicipality(r.name) ? bestName(r) : "");
    return name ? [{ name: cityOf(r)?.name ?? familiar(name, r), lat: r.lat, lon: r.lon, big: !!r.city && !r.town && !r.village }] : [];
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
