/**
 * Stations Jesse knows about that the map data gets wrong. Easy to add to: one line each.
 *
 * CLOSED: never suggested anywhere (fuel stops, "Skip or swap", fill up before the day's end), until Jesse says it
 * is open again. Matched by spot (within `m` metres) and, to catch a renamed or duplicate map entry, by name nearby.
 * PREFERRED: good stops on busy routes, chosen over other stations when they fit the tank range (the range still wins).
 */
import { haversineKm } from "./geo";

type Spot = { lat: number; lon: number };
type Known = Spot & { label: string; m: number; name?: RegExp; since: string };

export const CLOSED_STATIONS: Known[] = [
  // Jesse, Dec 25 2026: closed down. N1 between Ventersburg and Winburg (map data calls it "Jakkalsdrift").
  { label: "Jakkalsdraai, N1 near Winburg", lat: -28.3996, lon: 27.036, m: 600, name: /jakkals/i, since: "2026-12-25" },
];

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

export function isKnownClosed(s: Spot & { names?: (string | undefined)[] }): boolean {
  return CLOSED_STATIONS.some((c) => dist(c, s) <= c.m || (!!c.name && dist(c, s) <= 5000 && (s.names ?? []).some((n) => !!n && c.name!.test(n))));
}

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
