/**
 * Links that open a day or a fuel stop in Google Maps or Waze (Jesse, Dec 22). Plain public links: no key, no cost.
 * Google Maps: https://developers.google.com/maps/documentation/urls/get-started (up to 3 stops in between on a phone).
 * Waze: https://developers.google.com/waze/deeplinks (one destination only). Both open the app if installed, else the website.
 */
import { haversineKm } from "./geo";

/** For now Beeline is the only navigation app (Jesse, Dec 28): no buttons or links to Google Maps, Waze or the phone's own app. True brings them all back. */
export const OTHER_APPS: boolean = false;

/** A day on another road than the usual one: spots that keep Google Maps on it. */
type Guided = { pref?: { guide?: [number, number][] }; calm?: { guide: [number, number][] } };
const guideOf = (f: Guided) => f.pref?.guide ?? f.calm?.guide ?? [];

export type NavPoint = { lat: number; lon: number; label: string; kind: "start" | "via" | "fuel" | "end" };

const ll = (p: { lat: number; lon: number }) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
export const GOOGLE_MAX_STOPS = 3; // stops in between per link, as Google allows on phones

/** Google Maps directions through the points, in order. */
export function googleDir(points: NavPoint[]): string {
  const [o, ...rest] = points;
  const d = rest[rest.length - 1];
  const w = rest.slice(0, -1);
  const q = new URLSearchParams({ api: "1", origin: ll(o), destination: ll(d), travelmode: "driving" });
  if (w.length) q.set("waypoints", w.map(ll).join("|"));
  return `https://www.google.com/maps/dir/?${q}`;
}

/**
 * A part of a day's road, from and to in km from the start, on Google Maps from where it begins to where it ends (Jesse, Dec 27).
 * Points in between keep Google on the same road. The saved line has a point about every km of road, so between two points the road
 * is at least 1 km long, however close they are on a twisty road.
 */
export function stretchLink(f: { line: [number, number][]; route_km: number }, [from, to]: [number, number]): string | null {
  if (f.line.length < 2 || !(to > from)) return null;
  const at = [0];
  for (let i = 1; i < f.line.length; i++) at.push(at[i - 1] + Math.max(i < f.line.length - 1 ? 1 : 0, haversineKm(f.line[i - 1], f.line[i])));
  const scale = f.route_km / (at[at.length - 1] || 1);
  const near = (km: number) => at.reduce((best, x, i) => (Math.abs(x * scale - km) < Math.abs(at[best] * scale - km) ? i : best), 0);
  const picks = [...new Set(Array.from({ length: GOOGLE_MAX_STOPS + 2 }, (_, i) => near(from + ((to - from) * i) / (GOOGLE_MAX_STOPS + 1))))];
  if (picks.length < 2) return null;
  return googleDir(picks.map((i) => ({ lat: f.line[i][0], lon: f.line[i][1], label: "", kind: "via" })));
}

/** Google Maps from where the rider is to a place on the day's own road, past the spots that keep it there. Null when that is the usual road. */
export function onOwnRoad(f: { line: [number, number][]; route_km: number } & Guided, fromKm: number, to: { lat: number; lon: number }, toKm: number): string | null {
  const at = [0];
  for (let i = 1; i < f.line.length; i++) at.push(at[i - 1] + haversineKm(f.line[i - 1], f.line[i]));
  const kmOf = (p: [number, number]) => (at[f.line.reduce((b, q, i) => (haversineKm(p, q) < haversineKm(p, f.line[b]) ? i : b), 0)] * f.route_km) / (at[at.length - 1] || 1);
  const past = guideOf(f).filter((p) => { const km = kmOf(p); return km > fromKm + 1 && km < toKm - 1; });
  if (!past.length) return null;
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: ll(to), travelmode: "driving", waypoints: past.map(([lat, lon]) => ll({ lat, lon })).join("|") })}`;
}

/** The day as one or more Google links of at most 3 stops in between; each part starts where the last ended. */
export function googleParts(points: NavPoint[]): { url: string; to: string }[] {
  const out: { url: string; to: string }[] = [];
  let i = 0;
  while (i < points.length - 1) {
    const part = points.slice(i, i + GOOGLE_MAX_STOPS + 2);
    out.push({ url: googleDir(part), to: part[part.length - 1].label });
    i += part.length - 1;
  }
  return out;
}

/** Android: the phone offers Google Maps, Waze or its default app (Jesse, Dec 22: no choice inside our app). */
export const geoLink = (p: { lat: number; lon: number }, label: string) => `geo:${ll(p)}?q=${ll(p)}(${encodeURIComponent(label)})`;

/** Waze: drive to one point. */
export const wazeTo = (p: { lat: number; lon: number }) => `https://waze.com/ul?ll=${encodeURIComponent(ll(p))}&navigate=yes`;

/** Google Maps: drive to one point. */
export const googleTo = (p: { lat: number; lon: number }) => `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: ll(p), travelmode: "driving" })}`;

/** Fuel stations around a stop on Google Maps, with their opening hours. No brand (Jesse, Dec 25): the rider picks one there. */
export function googleCheck(s: { lat: number; lon: number; name: string }): string {
  const label = s.name.split(" · ").pop()!;
  // Far from a town ("19 km from Parys"), search around the spot itself.
  const where = /^\d+ km from /.test(label) ? ll(s) : label.replace(/^near /, "").replace(/ \(\d+ km\)$/, "").split(",")[0];
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `fuel station near ${where}` })}`;
}

/** The day's points in riding order: start, via points and fuel stops by their place along the route, end. */
export function dayPoints(leg: {
  from_place: { lat: number; lon: number; name: string }; to_place: { lat: number; lon: number; name: string };
  via: { lat: number; lon: number; name: string }[]; fuel: (Guided & { line: [number, number][]; stops: { lat: number; lon: number; km: number; name: string }[] }) | null;
}): NavPoint[] {
  const short = (n: string) => n.split(",")[0];
  const line = leg.fuel?.line ?? [];
  const along = (p: { lat: number; lon: number }) => {
    if (!line.length) return 0;
    let best = 0; let bd = Infinity;
    line.forEach(([a, b], i) => { const d = (a - p.lat) ** 2 + (b - p.lon) ** 2; if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const mid: (NavPoint & { at: number })[] = [
    ...leg.via.map((v, i) => ({ lat: v.lat, lon: v.lon, label: short(v.name), kind: "via" as const, at: line.length ? along(v) : i })),
    ...(leg.fuel?.stops ?? []).map((s) => ({ lat: s.lat, lon: s.lon, label: `⛽ ${s.name.split(" · ").pop()}`, kind: "fuel" as const, at: along(s) })),
    // A road the app found itself: Google would take the usual one without a few spots on it (fuel.ts liked).
    ...(leg.fuel ? guideOf(leg.fuel) : []).map(([lat, lon]) => ({ lat, lon, label: "a point on your road", kind: "via" as const, at: along({ lat, lon }) })),
  ].sort((a, b) => a.at - b.at);
  return [
    { lat: leg.from_place.lat, lon: leg.from_place.lon, label: short(leg.from_place.name), kind: "start" },
    ...mid.map(({ at: _at, ...p }) => p),
    { lat: leg.to_place.lat, lon: leg.to_place.lon, label: short(leg.to_place.name), kind: "end" },
  ];
}
