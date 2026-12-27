import { stopTown } from "./stopTown";
import type { FuelStop } from "./types";

/** How the "Trip alerts" phone app (android/) says a fuel stop: "Shell in Coligny", "Engen near Laingsburg", or "" when no town is known. */
export function spokenStop(s: FuelStop): string {
  const town = stopTown(s)?.name;
  if (!town || /^Stop\b/.test(town)) return s.brand ?? "";
  const place = s.name.split(" · ").pop()!.replace(/\s*\(.*\)$/, ""), brand = s.brand || (s.name.includes(" · ") ? s.name.split(" · ")[0] : "");
  const where = /^near /.test(place) ? place : /^\d+ km from /.test(place) ? place.replace(/^(\d+) km/, "$1 kilometres") : `in ${place}`;
  return brand ? `${brand} ${where}` : where;
}
