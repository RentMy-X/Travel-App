import { fetchJson } from "./http";
import type { Place } from "./types";
import { geoapifyKey, gReverse, gSearch, gTownsAround } from "./geoapify";
import { cityOf, townsOnly } from "./cities";
import { familiar, isMunicipality, otherName, newNameFor, region } from "./names";

/** Straight-line km past all these places. */
/** How far a point is from a road ([lat, lon] points), in km as the crow flies. */
export function kmToLine(p: { lat: number; lon: number }, line: [number, number][]): number {
  const cos = Math.cos((p.lat * Math.PI) / 180);
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)], b = line[i];
    const ax = (a[1] - p.lon) * cos, ay = a[0] - p.lat, dx = (b[1] - a[1]) * cos, dy = b[0] - a[0], len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy) * 111.2);
  }
  return best;
}
export const crowKm = (ps: { lat: number; lon: number }[]) => ps.slice(1).reduce((a, p, i) => a + haversineKm([ps[i].lat, ps[i].lon], [p.lat, p.lon]), 0);

export function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

type NominatimHit = { display_name: string; lat: string; lon: string; name?: string; address?: Record<string, string> };
type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; city?: string; town?: string; village?: string; county?: string; state?: string; country?: string; countrycode?: string };
};
type Hit = Place & { country: string };

const clean = (v: string) => v.replace(/ (Local|Metropolitan|District) Municipality$/, "");

// Places to stay, shown with their kind so they're easy to tell apart from towns.
const STAY_KIND: Record<string, string> = {
  camp_site: "Camp site", caravan_site: "Caravan park", resort: "Resort", chalet: "Chalets", guest_house: "Guest house",
  hotel: "Hotel", motel: "Motel", hostel: "Backpackers", alpine_hut: "Hut", wilderness_hut: "Hut", apartment: "Self-catering",
};
// Settlements, from cities down to hamlets and farms. Streets, shops and the like are left out.
const PLACE_KINDS = new Set(["city", "town", "village", "hamlet", "suburb", "locality", "isolated_dwelling", "farm", "neighbourhood"]);

type PhotonHit = PhotonFeature & { properties: { osm_key?: string; osm_value?: string } };

// Kinds never offered (streets, buildings, shops and the like), even in the unfiltered fallback search.
const SKIP_KEYS = new Set(["highway", "building", "shop", "office", "craft", "amenity", "man_made", "power", "barrier", "waterway"]);

function photonLabel(f: PhotonHit, any = false): Hit | null {
  const p = f.properties;
  const v = p.osm_value ?? "";
  const k = p.osm_key ?? "";
  let kind = k === "tourism" || k === "leisure" ? STAY_KIND[v] : k === "place" && PLACE_KINDS.has(v) ? "" : null;
  if (kind == null && any && !SKIP_KEYS.has(k)) kind = v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  if (kind == null || !p.name) return null;
  const base = clean(p.name);
  const town = clean(p.city || p.town || p.village || "");
  const label = [base, kind, town && town !== base ? town : "", ...region(base, p.state, p.country)].filter(Boolean).join(", ");
  return { name: label, lat: +f.geometry.coordinates[1].toFixed(5), lon: +f.geometry.coordinates[0].toFixed(5), country: (p.countrycode ?? "").toLowerCase() };
}

/** Photon (OpenStreetMap data): forgives typos ("Barkley East" finds Barkly East) and favours places near `near`. */
async function photon(q: string, near: [number, number], tag: string | null): Promise<Hit[]> {
  const filter = tag ? `&osm_tag=${tag}` : "";
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10&lang=en${filter}&lat=${near[0]}&lon=${near[1]}&location_bias_scale=0.3`;
  const j = await fetchJson<{ features: PhotonHit[] }>(url, { timeoutMs: 8000 });
  return j.features.map((f) => photonLabel(f, !tag)).filter((h): h is Hit => !!h);
}

/** Nominatim: exact matches for settlements of any size and places to stay. */
async function nominatim(q: string): Promise<Hit[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=10&q=${encodeURIComponent(q)}`;
  const hits = await fetchJson<(NominatimHit & { category?: string; type?: string })[]>(url, { headers: { "Accept-Language": "en" }, timeoutMs: 8000 });
  return hits.flatMap((h) => {
    const kind = h.category === "tourism" || h.category === "leisure" ? STAY_KIND[h.type ?? ""] : h.category === "place" && PLACE_KINDS.has(h.type ?? "") ? "" : null;
    if (kind == null) return [];
    const a = Object.fromEntries(Object.entries(h.address ?? {}).map(([k, v]) => [k, clean(v)]));
    const town = a.city || a.town || a.village || a.hamlet || a.suburb || "";
    const base = clean(h.name || town || h.display_name.split(",")[0]);
    const label = [base, kind, town && town !== base ? town : "", ...region(base, a.state, a.country)].filter(Boolean).join(", ");
    return [{ name: label, lat: +(+h.lat).toFixed(5), lon: +(+h.lon).toFixed(5), country: (a.country_code ?? "").toLowerCase() }];
  });
}

/**
 * Place search (towns down to hamlets and farms, plus camp sites, resorts and other places to stay):
 * both services together, duplicates merged, nearest to `near` first (up to 10).
 * `near` is roughly where Jesse is (from his internet connection), else the middle of South Africa.
 */
export async function geocode(q: string, near: [number, number] = [-29, 25]): Promise<Place[]> {
  const other = otherName(q);
  // A familiar old name ("Port Elizabeth") is searched as the town's current name; results show both names.
  const renamed = other ? null : newNameFor(q);
  if (renamed) q = renamed;
  const found = other ? await bothNames(q, other, near) : await geocodeRaw(q, near);
  // Never offer a municipality as a place (Jesse, Dec 22): only real towns, villages and places to stay.
  return found.filter((p) => !isMunicipality(p.name.split(",")[0])).map((p) => ({ ...p, name: familiar(p.name) }));
}

/** A town the app calls by another name than the map does: not every map service knows both, so both are asked for. */
async function bothNames(q: string, other: string, near: [number, number]): Promise<Place[]> {
  const res = await Promise.allSettled([geocodeRaw(other, near), geocodeRaw(q, near)]);
  if (res.every((r) => r.status === "rejected")) throw (res[0] as PromiseRejectedResult).reason;
  const out: Place[] = [];
  for (const p of res.flatMap((r) => (r.status === "fulfilled" ? r.value : []))) {
    const first = p.name.split(",")[0];
    if (!out.some((o) => o.name.split(",")[0] === first && haversineKm([o.lat, o.lon], [p.lat, p.lon]) < 5)) out.push(p);
  }
  return out.sort((x, y) => haversineKm(near, [x.lat, x.lon]) - haversineKm(near, [y.lat, y.lon])).slice(0, 12);
}

async function geocodeRaw(q: string, near: [number, number]): Promise<Place[]> {
  if (geoapifyKey()) {
    try {
      const g = await gSearch(q, near);
      if (g.length) return g;
    } catch (e) { console.error("Geoapify search failed, using Photon/Nominatim", e); }
  }
  // External web services (not the database), so asking them together is fine.
  const res = await Promise.allSettled([photon(q, near, "place"), photon(q, near, "tourism"), photon(q, near, "leisure:resort"), nominatim(q)]);
  const all = res.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  // Few hits: try once more without a kind filter (still no streets or shops), e.g. a farm or station name.
  if (all.length < 3) all.push(...(await photon(q, near, null).catch(() => [] as Hit[])));
  if (!all.length && res.every((r) => r.status === "rejected")) throw (res[0] as PromiseRejectedResult).reason;
  const out: Hit[] = [];
  for (const h of all) {
    if (!h.name) continue;
    const first = h.name.split(",")[0];
    if (out.some((o) => o.name === h.name || (o.name.split(",")[0] === first && haversineKm([o.lat, o.lon], [h.lat, h.lon]) < 2))) continue;
    out.push(h);
  }
  return out
    .sort((x, y) => haversineKm(near, [x.lat, x.lon]) - haversineKm(near, [y.lat, y.lon]))
    .slice(0, 10)
    .map(({ name, lat, lon }) => ({ name, lat, lon }));
}

type NearPlace = { name: string; lat: number; lon: number; big: boolean };

/** Nearby towns, cities and villages from Photon's reverse lookup. */
async function photonReverse(lat: number, lon: number): Promise<NearPlace[]> {
  const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&osm_tag=place&radius=40&limit=10&lang=en`;
  const j = await fetchJson<{ features: (PhotonFeature & { properties: { osm_value?: string } })[] }>(url, { timeoutMs: 8000 });
  return townsOnly(j.features
    .filter((f) => ["city", "town", "village"].includes(f.properties.osm_value ?? "") && f.properties.name)
    .map((f) => ({ name: clean(f.properties.name!), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], big: f.properties.osm_value !== "village" })));
}

/** The settlement Nominatim puts this point in (town zoom). */
async function nominatimReverse(lat: number, lon: number): Promise<NearPlace[]> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&addressdetails=1&lat=${lat}&lon=${lon}`;
  const h = await fetchJson<NominatimHit>(url, { headers: { "Accept-Language": "en" }, timeoutMs: 8000 });
  const a = h.address ?? {};
  const name = a.city || a.town || a.village || a.hamlet || a.suburb;
  return name ? [{ name: cityOf({ lat, lon })?.name ?? clean(name), lat: +h.lat, lon: +h.lon, big: !a.village && !a.hamlet }] : [];
}

/** "Keimoes", or "12 km from Kenhardt" when the point is outside a town. Prefers real towns over nearby hamlets. */
export function townLabel(places: NearPlace[], lat: number, lon: number): string {
  let best: { name: string; score: number; d: number } | null = null;
  for (const p of places) {
    const d = haversineKm([lat, lon], [p.lat, p.lon]);
    const score = d * (p.big ? 0.6 : 1);
    if (!best || score < best.score) best = { name: p.name, score, d };
  }
  if (!best) return "";
  const km = Math.round(best.d);
  // Jesse (Dec 22): in the town = just its name; within 15 km = "near X"; further = "22 km from X".
  return km <= 3 ? best.name : km <= 15 ? `near ${best.name}` : `${km} km from ${best.name}`;
}

/** Town for one point from Photon, then Nominatim. Returns "" only if both services fail. */
export async function reverseTown(lat: number, lon: number): Promise<string> {
  const t = await reverseTownRaw(lat, lon);
  return isMunicipality(t) ? "" : familiar(t);
}

async function reverseTownRaw(lat: number, lon: number): Promise<string> {
  if (geoapifyKey()) {
    try {
      const t = townLabel(await gTownsAround(lat, lon, 40000), lat, lon) || townLabel(await gReverse(lat, lon), lat, lon);
      if (t) return t;
    } catch { /* try the free services */ }
  }
  try {
    const t = townLabel(await photonReverse(lat, lon), lat, lon);
    if (t) return t;
  } catch { /* try the next service */ }
  try {
    return townLabel(await nominatimReverse(lat, lon), lat, lon);
  } catch {
    return "";
  }
}

export function mapsLink(p: { lat: number; lon: number }): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
}
