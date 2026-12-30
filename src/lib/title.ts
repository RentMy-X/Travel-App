/** Trip titles: the name the rider typed, and the route ("Linden - Clarens - Linden") worked out from the days. */
type P = { name: string; lat: number; lon: number };
type L = { from_place: P; to_place: P; via?: P[] };

const short = (p: P) => p.name.split(",")[0].replace(/ (Local|Metropolitan|District) Municipality$/, "");

/** "Start - End" one way; otherwise "Start - furthest point - Start". "" when the trip has no days. */
export function routeTitle(direction: string, legs: L[]): string {
  if (!legs.length) return "";
  const from = legs[0].from_place;
  if (direction === "oneway") return `${short(from)} - ${short(legs[legs.length - 1].to_place)}`;
  const dist = (p: P) => (p.lat - from.lat) ** 2 + ((p.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180)) ** 2;
  const furthest = (ps: P[]) => ps.reduce((a, b) => (dist(b) > dist(a) ? b : a), from);
  let far = furthest(legs.map((l) => l.to_place));
  // A round of one day: the furthest place on the way.
  if (dist(far) < 1e-4) far = furthest(legs.flatMap((l) => l.via ?? []));
  return `${short(from)} - ${short(far)} - ${short(from)}`;
}

/** Longest name of a trip. */
export const NAME_MAX = 80;
export const NO_NAME = "Give your trip a name first";

/** Bold title and the route line under it. Every new trip has a name (Jesse, Dec 28); an older one without goes by its route, which is then not repeated below. */
export function tripTitles(name: string | null, direction: string, legs: L[]): { title: string; route: string } {
  const typed = (name ?? "").trim(), route = routeTitle(direction, legs);
  return typed ? { title: typed, route } : { title: route || "Trip", route: "" };
}
