import { cityOf } from "./cities";
import { haversineKm } from "./geo";
import type { FuelPlan } from "./types";

/** City streets are no longer in it (Jesse, Dec 27). Plans without this number were made before that and are measured once more. */
export const TWISTY_V = 2;
export type Twisty = { twisty_km: number; twisty_at: [number, number][]; twisty_v: number };

/** Degrees a road turns per km, below which a detour in a city is only its street corners. Measured: Johannesburg, Pretoria and Munich 30 to 100, Chapman's Peak and the passes above Medellín and Grenoble 140 to 300. */
const STREET_TURNS = 120;
/** Points per km for measuring the turns. */
const PER_KM = 10;

/** How much the road has turned up to each point, in degrees, with a point every 100 m so that every map service gives the same. */
function turned(line: [number, number][], cum: number[]): number[] {
  const pts: [number, number][] = [];
  for (let n = 0, s = 0; n / PER_KM <= cum[cum.length - 1]; n++) {
    while (s < cum.length - 2 && cum[s + 1] < n / PER_KM) s++;
    const t = (n / PER_KM - cum[s]) / (cum[s + 1] - cum[s] || 1), [a, b] = [line[s], line[s + 1]];
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  const heading = pts.slice(1).map((b, i) => (Math.atan2((b[1] - pts[i][1]) * Math.cos((b[0] * Math.PI) / 180), b[0] - pts[i][0]) * 180) / Math.PI);
  const out = [0];
  for (let i = 1; i < heading.length; i++) { const d = Math.abs(heading[i] - heading[i - 1]); out.push(out[i - 1] + Math.min(d, 360 - d)); }
  return out;
}

/**
 * Kilometres of twisty road on a route (Jesse, Dec 23), and where the longer parts are, in km from the start (Jesse, Dec 26).
 * From the full-detail route line: along each 5 km stretch, the road is twisty when it is at least 25% longer than the straight line between the stretch's ends. Checked on
 * real roads: N1 Joburg-Bloemfontein 1%, N2 George-Port Elizabeth 6%, Clarence Drive 13%, Meiringspoort 28%,
 * Maseru-Mokhotlong 36%, Swartberg Pass 49%, Long Tom Pass 58%. Must run on the full line, not the stored 1 km one.
 * City streets don't count (Jesse, Dec 27): in or beside a city, a stretch also has to bend like a mountain road.
 */
export function twisty(line: [number, number][], routeKm: number): Twisty {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + haversineKm(line[i - 1], line[i]));
  const total = cum[cum.length - 1], scale = routeKm / (total || 1);
  const at: [number, number][] = [];
  let turns: number[] | undefined;
  const streets = (a: number, ends: [number, number][]) => {
    if (!ends.some(([lat, lon]) => cityOf({ lat, lon }))) return false;
    turns ??= turned(line, cum);
    return (turns[Math.min(turns.length - 1, (a + 5) * PER_KM - 1)] - turns[a * PER_KM]) / 5 < STREET_TURNS;
  };
  let tw = 0, j = 0, k = 0;
  for (let a = 0; a + 5 <= total; a += 1) {
    while (j < cum.length - 1 && cum[j] < a) j++;
    if (k < j) k = j;
    while (k < cum.length - 1 && cum[k] < a + 5) k++;
    const chord = haversineKm(line[j], line[k]);
    if (!(chord > 0.05 && (cum[k] - cum[j]) / chord >= 1.25)) continue;
    if (streets(a, [line[j], line[k]])) continue;
    tw++;
    const last = at[at.length - 1];
    if (last && a - last[1] <= 5) last[1] = a + 5; else at.push([a, a + 5]);
  }
  // Only the longer parts (10 km or more), to keep the day screen simple (Jesse, Dec 26).
  return { twisty_km: tw, twisty_at: at.filter(([a, b]) => b - a >= 10).map(([a, b]) => [Math.round(a * scale), Math.round(b * scale)]), twisty_v: TWISTY_V };
}

/** A saved plan to measure once more: its twisty parts were never kept, or it goes through a city and may still count its streets. */
export function measureAgain(f: FuelPlan | null | undefined): boolean {
  if (!f || f.twisty_km === 0 || f.twisty_v === TWISTY_V) return false;
  return !f.twisty_at || f.line.some(([lat, lon]) => cityOf({ lat, lon }));
}
