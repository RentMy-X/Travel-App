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

/** Place search via OpenStreetMap Nominatim. Biased to southern Africa but worldwide. */
export async function geocode(q: string): Promise<Place[]> {
  // viewbox (not bounded) ranks places in southern Africa first but still finds the rest of the world.
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&viewbox=10,-36,41,-15&bounded=0&q=${encodeURIComponent(q)}`;
  const hits = await fetchJson<NominatimHit[]>(url, { headers: { "Accept-Language": "en" } });
  return hits.map((h) => {
    const a = Object.fromEntries(
      Object.entries(h.address ?? {}).map(([k, v]) => [k, v.replace(/ (Local|Metropolitan|District) Municipality$/, "")]),
    );
    const town = a.city || a.town || a.village || a.hamlet || a.suburb || "";
    const region = a.state || a.country || "";
    const base = (h.name || town || h.display_name.split(",")[0]).replace(/ (Local|Metropolitan|District) Municipality$/, "");
    const label = [base, town && town !== base ? town : "", region].filter(Boolean).join(", ");
    return { name: label, lat: +(+h.lat).toFixed(5), lon: +(+h.lon).toFixed(5) };
  });
}

export function mapsLink(p: { lat: number; lon: number }): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
}
