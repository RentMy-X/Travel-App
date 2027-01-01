import { roadOf } from "./fuel";
import { geoapifyKey, gMatch } from "./geoapify";
import { haversineKm, kmToLine } from "./geo";
import type { Fix } from "./gravel";
import type { FuelPlan, Place } from "./types";

/**
 * A day's road as a GPX file, for the rider's navigation app (Jesse, Jan 1; tried with Beeline only). Such an app fits the line to its own map and gives the turns, so the line has to be exact:
 * the road is looked up again in full detail, and not taken from the stored line with its point a km.
 * What Beeline reads: https://support.beeline.co/en/articles/11155912-gpx-import-modes-turn-by-turn-breadcrumb-and-waypoint
 */
type Pt = [number, number];

/** Points at even distances along a line, at most `most` of them. */
function evenly(line: Pt[], most: number): Pt[] {
  const total = lengthKm(line), step = Math.max(0.2, total / (most - 2)), out: Pt[] = [line[0]];
  let next = step, at = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], d = haversineKm(a, b);
    for (; next <= at + d; next += step) { const t = (next - at) / d; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    at += d;
  }
  out.push(line[line.length - 1]);
  return out;
}
const lengthKm = (line: Pt[]) => line.reduce((t, p, i) => (i ? t + haversineKm(line[i - 1], p) : 0), 0);

/** Whether two lines are the same road. Slip roads may be drawn differently, so a few points may be a little further off. */
export function sameRoad(a: Pt[], b: Pt[]): boolean {
  if (Math.abs(lengthKm(a) / lengthKm(b) - 1) > 0.03) return false;
  return [[a, b], [b, a]].every(([x, y]) => {
    const off = evenly(x, 600).map(([lat, lon]) => kmToLine({ lat, lon }, y));
    return Math.max(...off) < 0.6 && off.filter((k) => k > 0.1).length <= off.length * 0.03;
  });
}

/**
 * The app's own road (lib/finder.ts) comes from simplified data without slip roads, and on a motorway it can lie on the wrong side. The map
 * service puts it on the real road. Its answer only counts when it is still the same road; without it the app's own line has to do.
 */
async function onTheRoad(line: Pt[]): Promise<Pt[]> {
  if (!geoapifyKey()) return line;
  try {
    const m = await gMatch(evenly(line, 1000));
    if (sameRoad(m, line)) return m;
    console.error("The matched road is another road, the app's own line is used");
  } catch (e) { console.error("Matching a road failed", e); }
  return line;
}

/** The exact line of a planned day. Null when the map service now gives another road than the one in the plan. */
export async function exactLine(points: Place[], f: FuelPlan, fixes: Fix[]): Promise<Pt[] | null> {
  const r = await roadOf(points, f, fixes);
  if (!r) return null;
  // As long as the plan's road, but is it that road? The stored line has a point about every km.
  if (f.line.length > 2 && f.line.filter(([lat, lon]) => kmToLine({ lat, lon }, r.line) > 0.3).length > f.line.length * 0.03) return null;
  return r.pref?.guide ? onTheRoad(r.line) : r.line;
}

/** The fuel stop nearest to the middle of the day, where the day can be cut in two; null when none is anywhere near it. */
export function middleStop(f: Pick<FuelPlan, "stops" | "route_km">) {
  const far = (s: { km: number }) => Math.abs(s.km - f.route_km / 2);
  const s = [...f.stops].sort((a, b) => far(a) - far(b))[0];
  return s && far(s) <= f.route_km * 0.35 ? s : null;
}

/** One half of a day: up to the middle fuel stop, or half the distance, and from there on. */
export function halfOf(line: Pt[], f: FuelPlan, part: 1 | 2): Pt[] {
  const s = middleStop(f), half = lengthKm(line) / 2;
  let cut = 1, km = 0, best = Infinity;
  for (let i = 1; i < line.length; i++) {
    km += haversineKm(line[i - 1], line[i]);
    const off = s ? haversineKm(line[i], [s.lat, s.lon]) : Math.abs(km - half);
    if (off < best) { best = off; cut = i; }
  }
  cut = Math.min(cut, line.length - 2);
  return part === 1 ? line.slice(0, cut + 1) : line.slice(cut);
}

const xml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** One track and nothing else: with waypoints beside it, Beeline leaves those out (tried by Jesse, Dec 27). */
export function gpx(name: string, line: Pt[]): string {
  const pts = line.map(([a, b]) => `${a.toFixed(6)}" lon="${b.toFixed(6)}`).filter((p, i, all) => p !== all[i - 1]);
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Travel App" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${xml(name)}</name><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>
<trk><name>${xml(name)}</name><trkseg>
${pts.map((p) => `<trkpt lat="${p}"/>`).join("\n")}
</trkseg></trk>
</gpx>
`;
}
