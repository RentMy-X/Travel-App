import { fetchJson } from "./http";
import type { Place } from "./types";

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

/** Photon (OpenStreetMap data): forgives typos ("Barkley East" finds Barkly East) and favours places near `near`. */
async function photon(q: string, near: [number, number]): Promise<Hit[]> {
  // osm_tag=place: towns, cities, villages and the like, no streets or businesses.
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10&lang=en&osm_tag=place&lat=${near[0]}&lon=${near[1]}&location_bias_scale=0.3`;
  const j = await fetchJson<{ features: PhotonFeature[] }>(url, { timeoutMs: 8000 });
  return j.features.map((f) => {
    const p = f.properties;
    const base = clean(p.name ?? p.city ?? "");
    const town = clean(p.city || p.town || p.village || "");
    const label = [base, town && town !== base ? town : "", p.state || p.country || ""].filter(Boolean).join(", ");
    return { name: label, lat: +f.geometry.coordinates[1].toFixed(5), lon: +f.geometry.coordinates[0].toFixed(5), country: (p.countrycode ?? "").toLowerCase() };
  });
}

/** Nominatim: exact town and city matches. */
async function nominatim(q: string): Promise<Hit[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&featureType=settlement&q=${encodeURIComponent(q)}`;
  const hits = await fetchJson<NominatimHit[]>(url, { headers: { "Accept-Language": "en" }, timeoutMs: 8000 });
  return hits.map((h) => {
    const a = Object.fromEntries(Object.entries(h.address ?? {}).map(([k, v]) => [k, clean(v)]));
    const town = a.city || a.town || a.village || a.hamlet || a.suburb || "";
    const region = a.state || a.country || "";
    const base = clean(h.name || town || h.display_name.split(",")[0]);
    const label = [base, town && town !== base ? town : "", region].filter(Boolean).join(", ");
    return { name: label, lat: +(+h.lat).toFixed(5), lon: +(+h.lon).toFixed(5), country: (a.country_code ?? "").toLowerCase() };
  });
}

/**
 * Town and city search: both services together, duplicates merged, nearest to `near` first (up to 8).
 * `near` is roughly where Jesse is (from his internet connection), else the middle of South Africa.
 */
export async function geocode(q: string, near: [number, number] = [-29, 25]): Promise<Place[]> {
  const [a, b] = await Promise.allSettled([photon(q, near), nominatim(q)]);
  const all = [...(a.status === "fulfilled" ? a.value : []), ...(b.status === "fulfilled" ? b.value : [])];
  if (!all.length && a.status === "rejected" && b.status === "rejected") throw a.reason;
  const out: Hit[] = [];
  for (const h of all) {
    if (!h.name) continue;
    if (out.some((o) => o.name === h.name || haversineKm([o.lat, o.lon], [h.lat, h.lon]) < 1)) continue;
    out.push(h);
  }
  return out
    .sort((x, y) => haversineKm(near, [x.lat, x.lon]) - haversineKm(near, [y.lat, y.lon]))
    .slice(0, 8)
    .map(({ name, lat, lon }) => ({ name, lat, lon }));
}

type NearPlace = { name: string; lat: number; lon: number; big: boolean };

/** Nearby towns, cities and villages from Photon's reverse lookup. */
async function photonReverse(lat: number, lon: number): Promise<NearPlace[]> {
  const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&osm_tag=place&radius=40&limit=10&lang=en`;
  const j = await fetchJson<{ features: (PhotonFeature & { properties: { osm_value?: string } })[] }>(url, { timeoutMs: 8000 });
  return j.features
    .filter((f) => ["city", "town", "village"].includes(f.properties.osm_value ?? "") && f.properties.name)
    .map((f) => ({ name: clean(f.properties.name!), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], big: f.properties.osm_value !== "village" }));
}

/** The settlement Nominatim puts this point in (town zoom). */
async function nominatimReverse(lat: number, lon: number): Promise<NearPlace[]> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&addressdetails=1&lat=${lat}&lon=${lon}`;
  const h = await fetchJson<NominatimHit>(url, { headers: { "Accept-Language": "en" }, timeoutMs: 8000 });
  const a = h.address ?? {};
  const name = a.city || a.town || a.village || a.hamlet || a.suburb;
  return name ? [{ name: clean(name), lat: +h.lat, lon: +h.lon, big: !a.village && !a.hamlet }] : [];
}

/** "Keimoes", or "near Kenhardt (12 km)" when the point is outside a town. Prefers real towns over nearby hamlets. */
export function townLabel(places: NearPlace[], lat: number, lon: number): string {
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

/** Town for one point from Photon, then Nominatim. Returns "" only if both services fail. */
export async function reverseTown(lat: number, lon: number): Promise<string> {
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
