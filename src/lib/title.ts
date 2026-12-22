/** Trip titles: the name the rider typed, and the route ("Linden - Clarens - Linden") worked out from the days. */
type P = { name: string; lat: number; lon: number };
type L = { from_place: P; to_place: P };

const short = (p: P) => p.name.split(",")[0].replace(/ (Local|Metropolitan|District) Municipality$/, "");

/** "Start - End" one way; otherwise "Start - furthest point - Start". "" when the trip has no days. */
export function routeTitle(direction: string, legs: L[]): string {
  if (!legs.length) return "";
  const from = legs[0].from_place;
  if (direction === "oneway") return `${short(from)} - ${short(legs[legs.length - 1].to_place)}`;
  const dist = (p: P) => (p.lat - from.lat) ** 2 + ((p.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180)) ** 2;
  const far = legs.map((l) => l.to_place).reduce((a, b) => (dist(b) > dist(a) ? b : a));
  return `${short(from)} - ${short(far)} - ${short(from)}`;
}

/** Bold title and the route line under it. With no typed name the route is the title and there's no route line. */
export function tripTitles(name: string | null, direction: string, legs: L[]): { title: string; route: string } {
  const route = routeTitle(direction, legs);
  const typed = (name ?? "").trim();
  return typed ? { title: typed, route: route && route !== typed ? route : "" } : { title: route || "Trip", route: "" };
}
