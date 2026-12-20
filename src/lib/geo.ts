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

/** Photon (OpenStreetMap data): forgives typos ("Barkley East" finds Barkly East) and ranks places near South Africa first. */
async function photon(q: string): Promise<Hit[]> {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8&lang=en&lat=-29&lon=25&location_bias_scale=0.3`;
  const j = await fetchJson<{ features: PhotonFeature[] }>(url, { timeoutMs: 8000 });
  return j.features.map((f) => {
    const p = f.properties;
    const base = clean(p.name ?? p.city ?? "");
    const town = clean(p.city || p.town || p.village || "");
    const label = [base, town && town !== base ? town : "", p.state || p.country || ""].filter(Boolean).join(", ");
    return { name: label, lat: +f.geometry.coordinates[1].toFixed(5), lon: +f.geometry.coordinates[0].toFixed(5), country: (p.countrycode ?? "").toLowerCase() };
  });
}

/** Nominatim: exact matches and street addresses. */
async function nominatim(q: string): Promise<Hit[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`;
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

/** Place search: both services together, duplicates merged, southern African places first, up to 8 results. */
export async function geocode(q: string): Promise<Place[]> {
  const [a, b] = await Promise.allSettled([photon(q), nominatim(q)]);
  const all = [...(a.status === "fulfilled" ? a.value : []), ...(b.status === "fulfilled" ? b.value : [])];
  if (!all.length && a.status === "rejected" && b.status === "rejected") throw a.reason;
  const near = ["za", "ls", "sz", "na", "bw", "zw", "mz"];
  const out: Hit[] = [];
  for (const h of all) {
    if (!h.name) continue;
    if (out.some((o) => o.name === h.name || haversineKm([o.lat, o.lon], [h.lat, h.lon]) < 1)) continue;
    out.push(h);
  }
  return out
    .map((h, i) => ({ h, i, score: (near.includes(h.country) ? 0 : 100) + i }))
    .sort((x, y) => x.score - y.score)
    .slice(0, 8)
    .map(({ h }) => ({ name: h.name, lat: h.lat, lon: h.lon }));
}

export function mapsLink(p: { lat: number; lon: number }): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
}
