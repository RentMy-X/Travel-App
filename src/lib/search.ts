import { geocode, haversineKm } from "./geo";
import { findStays, words } from "./stays";
import type { Place } from "./types";

/**
 * The place search of the screens: the map services (geocode in lib/geo.ts) and our own places to stay (lib/stays.ts) together. A file of its own,
 * because our own places are read from a file on the server, and lib/geo.ts is used on the phone as well.
 */
export async function findPlaces(q: string, near: [number, number] = [-29, 25]): Promise<Place[]> {
  const [map, own] = await Promise.allSettled([geocode(q, near), findStays(q, near)]);
  if (own.status === "rejected") console.error("Search in our own places to stay failed", own.reason);
  const stays = own.status === "fulfilled" ? own.value : [];
  if (map.status === "rejected" && !stays.length) throw map.reason;
  if (map.status === "rejected") console.error("Place search failed, only our own places to stay", map.reason);
  const found = map.status === "fulfilled" ? map.value : [], head = (p: Place) => words(p.name.split(",")[0]);
  // The same place from the map service, sometimes with a longer or shorter name ("Wandersheim Cottages").
  const known = (p: Place) => found.some((f) => {
    const [a, b] = [head(f), head(p)].sort((x, y) => x.length - y.length);
    return haversineKm([f.lat, f.lon], [p.lat, p.lon]) < 1.5 && a.every((w) => b.includes(w));
  });
  // Whoever types a town wants the town, not every guest house that is called after it.
  const typed = words(q.split(",")[0]).join(""), town = found.some((p) => p.name.split(",")[0].split(" (").some((n) => words(n).join("") === typed));
  const more = stays.filter((s) => (!town || s.exact) && !known(s.place));
  const top = town ? [] : more.filter((s) => s.exact);
  return [...top, ...found.map((place) => ({ place })), ...more.filter((s) => !top.includes(s))].map((s) => s.place).slice(0, 14);
}
