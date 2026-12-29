import type { Leg } from "./types";
import type { Area } from "@/components/PickArea";

/** A ride for the map to pick a place on: its places, and its road in at most about 150 points. */
export function rideArea(leg: Pick<Leg, "from_place" | "to_place" | "via" | "fuel"> | undefined): Area {
  if (!leg) return {};
  const line = leg.fuel?.line ?? [], step = Math.max(1, Math.ceil(line.length / 150));
  return {
    places: [leg.from_place, ...leg.via, leg.to_place].map(({ lat, lon }) => ({ lat, lon })),
    ...(line.length > 1 ? { line: line.filter((_, i) => i % step === 0 || i === line.length - 1) } : {}),
  };
}
