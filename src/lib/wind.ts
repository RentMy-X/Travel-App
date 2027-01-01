import { fetchJson } from "./http";
import { daysBetween } from "./dates";
import { haversineKm } from "./geo";
import type { Leg } from "./types";
import type { Units } from "./units";

/**
 * Wind warnings: only for riding days in the next few days, at 30 km/h or more, between 08:00 and 18:00. From the front or
 * front-angled (Jesse, Dec 22) and, on a motorcycle, from the side (Jesse, Jan 1). Awareness only: fuel stops and limits don't change.
 * Data: MET Norway Locationforecast "complete" (wind_speed m/s 10-min mean at 10 m, wind_from_direction degrees
 * the wind comes FROM, 0 = north; wind_speed_of_gust only in the Nordic countries, in the first ~60 hours). Hourly at first, 6-hourly later.
 */
export const WIND_DAYS_AHEAD = 4;
export const STRONG_KMH = 30;
const FRONT_DEG = 45; // within 45 degrees of straight ahead counts as from the front
const SIDE_DEG = 135; // from there up to here as from the side, further round it comes from behind
const START_H = 8, END_H = 18, AVG_KMH = 80;
/** Hours ahead of UTC, near enough for an hourly forecast: South Africa's time there and in most of Europe, elsewhere by the sun. */
const utcOffset = (lon: number) => (lon >= 5 && lon <= 35 ? 2 : Math.round(lon / 15));

export type WindSample = { km: number; lat: number; lon: number; bearing: number; at: string };
export type WindReading = { from_deg: number; speed_ms: number; gust_ms: number | null };
export type WindWarning = { from: string; to: string; kmh: number; gust_kmh: number | null; angled: boolean; side: "no" | "also" | "only" };
/** `v` 2: looked at side wind too. */
export type WindResult = { v?: number; day: string; route_km: number; warnings: WindWarning[]; checked_at: string };

export function windDue(day: string, today: string): boolean {
  const d = daysBetween(today, day);
  return d >= 0 && d <= WIND_DAYS_AHEAD;
}

const rad = (d: number) => (d * Math.PI) / 180;
function bearing(a: [number, number], b: [number, number]): number {
  const [la1, lo1, la2, lo2] = [rad(a[0]), rad(a[1]), rad(b[0]), rad(b[1])];
  const y = Math.sin(lo2 - lo1) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(lo2 - lo1);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

/** Points about every 40 km along the day's road, with the riding direction there and the time the rider passes. */
export function samplePoints(line: [number, number][], day: string): WindSample[] {
  if (line.length < 2) return [];
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + haversineKm(line[i - 1], line[i]));
  const total = cum[cum.length - 1];
  const n = Math.max(2, Math.min(12, Math.round(total / 40) + 1));
  const out: WindSample[] = [];
  for (let k = 0; k < n; k++) {
    const target = Math.min(total - 0.5, Math.max(0.5, (total * (k + 0.5)) / n));
    let i = cum.findIndex((c) => c >= target);
    if (i < 1) i = 1;
    // Direction over the next ~5 km, so a bend at the point doesn't decide it.
    let j = i;
    while (j < line.length - 1 && cum[j] - cum[i - 1] < 5) j++;
    const hours = Math.min(END_H, START_H + target / AVG_KMH);
    const at = new Date(Date.parse(`${day}T00:00:00Z`) + (hours - utcOffset(line[i][1])) * 3600000).toISOString();
    out.push({ km: Math.round(target), lat: line[i][0], lon: line[i][1], bearing: bearing(line[i - 1], line[j]), at });
  }
  return out;
}

/** Degrees between straight ahead and where the wind comes from: 0 is from the front, 90 from the side, 180 from behind. */
export function frontAngle(fromDeg: number, heading: number): number {
  return Math.abs(((fromDeg - heading + 540) % 360) - 180);
}

type MetEntry = { time: string; data: { instant: { details: { wind_speed?: number; wind_from_direction?: number; wind_speed_of_gust?: number } } } };

async function metWind(lat: number, lon: number): Promise<MetEntry[]> {
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
  const j = await fetchJson<{ properties: { timeseries: MetEntry[] } }>(url, { timeoutMs: 15000 });
  return j.properties.timeseries;
}

export function readingAt(series: MetEntry[], at: string): WindReading | null {
  const t = Date.parse(at);
  let best: MetEntry | null = null;
  for (const e of series) if (!best || Math.abs(Date.parse(e.time) - t) < Math.abs(Date.parse(best.time) - t)) best = e;
  const d = best?.data.instant.details;
  if (!best || Math.abs(Date.parse(best.time) - t) > 4 * 3600000 || d?.wind_speed == null || d.wind_from_direction == null) return null;
  return { from_deg: d.wind_from_direction, speed_ms: d.wind_speed, gust_ms: d.wind_speed_of_gust ?? null };
}

/** Named points along the day (start, fuel stops, end) for "between X and Y". */
function namedPoints(leg: Leg): { km: number; name: string }[] {
  const short = (n: string) => n.replace(/^near /, "").replace(/^\d+ km from /, "").split(" · ").pop()!.split(",")[0].trim();
  const f = leg.fuel!;
  return [{ km: 0, name: short(leg.from_place.name) }, ...f.stops.map((s) => ({ km: s.km, name: short(s.name) })), { km: f.route_km, name: short(leg.to_place.name) }];
}

export function warningsFrom(leg: Leg, samples: WindSample[], readings: (WindReading | null)[]): WindWarning[] {
  const limit = STRONG_KMH / 3.6, widest = leg.mode === "car" ? FRONT_DEG : SIDE_DEG;
  const hits = samples.map((s, i) => {
    const r = readings[i];
    if (!r || r.speed_ms < limit) return null;
    const a = frontAngle(r.from_deg, s.bearing);
    return a <= widest ? { s, r, a } : null;
  });
  const named = namedPoints(leg);
  const step = (leg.fuel!.route_km || 1) / Math.max(1, samples.length);
  const out: WindWarning[] = [];
  for (let i = 0; i < hits.length; i++) {
    if (!hits[i]) continue;
    let j = i;
    while (j + 1 < hits.length && hits[j + 1]) j++;
    const group = hits.slice(i, j + 1).map((h) => h!);
    const a = Math.max(0, group[0].s.km - step / 2), b = Math.min(leg.fuel!.route_km, group[group.length - 1].s.km + step / 2);
    const from = [...named].filter((p) => p.km <= a + 1).pop() ?? named[0];
    const to = named.find((p) => p.km >= b - 1) ?? named[named.length - 1];
    const front = group.filter((h) => h.a <= FRONT_DEG);
    const gusts = group.map((h) => h.r.gust_ms).filter((g): g is number => g != null);
    out.push({
      from: from.name, to: to.name,
      kmh: Math.round(Math.max(...group.map((h) => h.r.speed_ms)) * 3.6),
      gust_kmh: gusts.length ? Math.round(Math.max(...gusts) * 3.6) : null,
      angled: front.length > 0 && front.every((h) => h.a > 20),
      side: !front.length ? "only" : front.length < group.length ? "also" : "no",
    });
    i = j;
  }
  return out;
}

/** The day's wind check against the live forecast. Throws if the forecast can't be read. */
export async function checkWind(leg: Leg): Promise<WindResult> {
  const samples = samplePoints(leg.fuel?.line ?? [], leg.day);
  const cache = new Map<string, Promise<MetEntry[]>>();
  const readings = await Promise.all(samples.map((s) => {
    const k = `${s.lat.toFixed(2)},${s.lon.toFixed(2)}`;
    if (!cache.has(k)) cache.set(k, metWind(s.lat, s.lon));
    return cache.get(k)!.then((series) => readingAt(series, s.at));
  }));
  if (samples.length && readings.every((r) => r == null)) throw new Error("No wind forecast for this day yet.");
  return { v: 2, day: leg.day, route_km: leg.fuel?.route_km ?? 0, warnings: warningsFrom(leg, samples, readings), checked_at: new Date().toISOString() };
}

export function windText(w: WindWarning, u: Units): string {
  const where = w.from === w.to ? `around ${w.from}` : `between ${w.from} and ${w.to}`;
  const kind = w.side === "only" ? "Strong side wind" : w.side === "also" ? "Strong wind from the front and the side" : w.angled ? "Strong wind from the front at an angle" : "Strong headwind";
  const gust = w.gust_kmh && w.gust_kmh >= w.kmh + 10 ? `, gusts up to ${u.speed(w.gust_kmh)}` : "";
  const advice = [w.side !== "no" && "It can push your bike sideways, so slow down and take extra care when you pass trucks.", w.side !== "only" && "You may use more fuel and take longer."].filter(Boolean).join(" ");
  return `${kind} expected ${where}, about ${u.speed(w.kmh)}${gust}. ${advice}`;
}

/** The few words on the trip's list of days. */
export function windTag(ws: WindWarning[]): string {
  return ws.every((w) => w.side === "no") ? "Strong headwind" : ws.every((w) => w.side === "only") ? "Strong side wind" : "Strong headwind and side wind";
}

/** A saved check is still good for 3 hours, for the same day and route. */
export function windFresh(saved: WindResult | null, leg: Leg): saved is WindResult {
  return !!saved && saved.v === 2 && saved.day === leg.day && saved.route_km === (leg.fuel?.route_km ?? 0) && Date.now() - Date.parse(saved.checked_at) < 3 * 3600000;
}
