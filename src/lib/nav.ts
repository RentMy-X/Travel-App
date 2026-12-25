/**
 * Links that open a day or a fuel stop in Google Maps or Waze (Jesse, Dec 22). Plain public links: no key, no cost.
 * Google Maps: https://developers.google.com/maps/documentation/urls/get-started (up to 3 stops in between on a phone).
 * Waze: https://developers.google.com/waze/deeplinks (one destination only). Both open the app if installed, else the website.
 */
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
  via: { lat: number; lon: number; name: string }[]; fuel: { line: [number, number][]; stops: { lat: number; lon: number; km: number; name: string }[] } | null;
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
  ].sort((a, b) => a.at - b.at);
  return [
    { lat: leg.from_place.lat, lon: leg.from_place.lon, label: short(leg.from_place.name), kind: "start" },
    ...mid.map(({ at: _at, ...p }) => p),
    { lat: leg.to_place.lat, lon: leg.to_place.lon, label: short(leg.to_place.name), kind: "end" },
  ];
}
