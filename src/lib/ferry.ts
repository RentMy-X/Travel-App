/** The ferry's name from the map's driving instruction: "Take the Rødby (DK) - Puttgarden (D)/E 47 Ferry." → "Rødby (DK) - Puttgarden (D) Ferry". */
export function ferryName(text?: string): string {
  if (!text) return "";
  return text.split("; ").map((t) => t
    .replace(/^\s*(take|board|enter)( the)?\s+/i, "")
    .replace(/\/\s*[A-Z]{1,3}\s?\d+[A-Z]?/g, "")
    .replace(/\s*[.;]\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim()).filter(Boolean).join("; ");
}

/** A short crossing: at most 15 km or an hour of sailing. Km too, as the map services' sailing times differ a lot (Lavik to Oppedal, 6 km: over an hour on one). */
export const shortSail = (f: { sea_km: number; sail_min: number }) => f.sea_km <= 15 || f.sail_min <= 60;
/** A short ferry that saves a long way round is used by itself (Jesse, Dec 27: Bergen to Førde is 170 km with a ferry of 6 km, 501 km without), with the road as the option. */
export const shortFerry = (f: { sea_km: number; sail_min: number; ride_km: number; road_km?: number }) => !!f.road_km && shortSail(f) && f.road_km - f.ride_km >= 50 && f.road_km >= f.ride_km * 1.25;
