import type { FuelStop, Place } from "./types";

/** Town part of a fuel stop name ("Shell · Coligny" or "Engen · near Laingsburg (12 km)"). */
export function stopTown(s: FuelStop): Place | null {
  const last = s.name.split(" · ").pop() ?? "";
  const name = last.replace(/^near /, "").replace(/^\d+ km from /, "").replace(/\s*\(\d+ km\)$/, "").trim();
  return name && !/^(Fuel station|Refueling Point)/.test(name) ? { name, lat: s.lat, lon: s.lon } : null;
}
