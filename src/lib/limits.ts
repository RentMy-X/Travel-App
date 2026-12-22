import type { Leg } from "./types";

/** A day may be accepted when it is at most this many km over the daily limit. */
export const ACCEPT_OVER_KM = 100;

/** "ok" (within limit or no plan), "accepted" (rider accepted it), "over" (can accept), "far" (too far over to accept). */
export function limitState(leg: Pick<Leg, "mode" | "fuel" | "over_ok_km">, dayKm: number): "ok" | "accepted" | "over" | "far" {
  if (leg.mode === "car" || leg.mode === "air" || !leg.fuel || leg.fuel.route_km <= dayKm) return "ok";
  const over = leg.fuel.route_km - dayKm;
  if (over > ACCEPT_OVER_KM) return "far";
  return leg.over_ok_km != null && leg.fuel.route_km <= leg.over_ok_km ? "accepted" : "over";
}

/** On the route: within this many metres of the road. Jesse (Dec 22): a detour of 1.5 km or less (750 m each way)
 * counts as beside the road, like Kroonstad Ultra City on the N1; only further out is a stop labelled with its detour. */
export const ON_ROUTE_M = 750;
