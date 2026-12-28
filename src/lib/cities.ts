import raw from "@/data/cities.json";
import { countryAt } from "./borders";
import { haversineKm } from "./geo";
import { familiar } from "./names";
import { preferredStation } from "./stations";

/**
 * Towns, not suburbs (Jesse, Dec 26): wherever the app itself names a place, a suburb is called by its city (Irene is
 * Pretoria, Rosebank and Midrand are Johannesburg), because a rider in an unknown area can't tell the two apart. The map
 * marks many suburbs as towns or villages, so its own labels can't be used for this. Places the rider types or picks
 * (Linden, a farm, a camp site) keep their own name.
 *
 * src/data/cities.json: every city of 100,000 people or more, biggest first, as [name, lat, lon, km around it that belong
 * to it]: 29.5 km from a million people, 12 from 500,000, 9 from 300,000, else 6. Places inside a bigger city's area, and
 * townships beside a town with its own name, are left out. From GeoNames (geonames.org, CC BY 4.0).
 */
const CITIES = raw as unknown as [string, number, number, number][];
/** A village this close to a town is part of that town. */
const VILLAGE_KM = 4;

export type City = { name: string; lat: number; lon: number };

/** The city a point is in or right beside, if any. Never one across a border (Ladybrand is not Maseru). */
export function cityOf(p: { lat: number; lon: number }): City | null {
  for (const [name, lat, lon, km] of CITIES) {
    if (Math.abs(lat - p.lat) > 0.3 || haversineKm([lat, lon], [p.lat, p.lon]) > km) continue;
    const a = countryAt(p.lat, p.lon), b = countryAt(lat, lon);
    if (a && b && a !== b) continue;
    return { name: familiar(name, { lat, lon }), lat, lon };
  }
  return null;
}

/** The same places under the name of the city or town they belong to. They keep their own position, for measuring how far away they are. */
export function townsOnly<T extends City & { big: boolean }>(places: T[]): T[] {
  return places.map((p) => {
    const city = cityOf(p);
    if (city) return { ...p, name: city.name, big: true };
    const town = p.big ? undefined : nearestTown(p, places);
    return town ? { ...p, name: town.name, big: true } : p;
  });
}

/** The town a village is part of, among the places found around it. */
export const nearestTown = <T extends City & { big: boolean }>(p: City, places: T[]): T | undefined => {
  const km = (t: T) => haversineKm([p.lat, p.lon], [t.lat, t.lon]);
  return places.filter((t) => t.big && km(t) <= VILLAGE_KM).sort((a, b) => km(a) - km(b))[0];
};

/** A saved fuel stop's town ("Irene", "near Irene"), by its city if it is in one. A stop with a name of its own (Grasmere 1-Stop) keeps it. */
export function stopTown(s: City): string {
  if (preferredStation({ ...s, names: [s.name] })?.label) return s.name;
  const city = cityOf(s);
  return city && !s.name.includes(city.name) ? `${s.name.startsWith("near ") ? "near " : ""}${city.name}` : s.name;
}
