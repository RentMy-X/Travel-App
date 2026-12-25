/**
 * Good stops Jesse named on busy routes, chosen over other stations when they fit the tank range (the range still wins).
 * Closed stations, and good stops riders add themselves, are tips (src/lib/tips.ts), not listed here.
 */
import { haversineKm } from "./geo";

type Spot = { lat: number; lon: number };

type Preferred = { label?: string; town?: Spot & { m: number }; name?: RegExp; box?: [number, number, number, number] };
export const PREFERRED_STATIONS: Preferred[] = [
  // Jesse, Dec 25 2026: safe stops on the N1 between Johannesburg and Bloemfontein.
  { town: { lat: -27.6507, lon: 27.2348, m: 9000 } }, // Kroonstad
  { town: { lat: -28.0858, lon: 27.1386, m: 6000 } }, // Ventersburg
  // Engen 1-Stops just south of Johannesburg; named without a town (there is none). Only useful when the tank needs it.
  { label: "Vaal 1-Stop", name: /vaal/i, box: [-27.0, 27.5, -26.3, 28.3] },
  { label: "Grasmere 1-Stop", name: /grasmere/i, box: [-27.0, 27.5, -26.3, 28.3] },
];

const dist = (a: Spot, b: Spot) => haversineKm([a.lat, a.lon], [b.lat, b.lon]) * 1000;

/** The preferred station this is, if any (label: how to name it when there is no town to name). */
export function preferredStation(s: Spot & { names?: (string | undefined)[] }): Preferred | undefined {
  return PREFERRED_STATIONS.find((p) => {
    if (p.town) return dist(p.town, s) <= p.town.m;
    const [s0, w, n, e] = p.box!;
    if (s.lat < s0 || s.lat > n || s.lon < w || s.lon > e) return false;
    const txt = (s.names ?? []).filter(Boolean).join(" ");
    return p.name!.test(txt) && /1[- ]?stop|one ?stop/i.test(txt);
  });
}
