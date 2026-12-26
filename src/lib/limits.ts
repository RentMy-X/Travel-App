import type { Leg } from "./types";

/** A day may be accepted when it is at most this many km over the daily limit. */
export const ACCEPT_OVER_KM = 100;

/** A day this long in a straight line needs nights on the way first: planning it would use up a day's map lookups for nothing. */
export const FAR_KM = 2000;

/**
 * A day that crosses a border in Africa is half as long (Jesse, Dec 26: rather time to spare after a long wait than riding after dark).
 * Between these countries the posts are quicker, and only 100 km comes off. Names as in src/data/africa-countries.json.
 */
const EASY_BORDERS = ["South Africa", "Botswana", "Namibia", "Lesotho", "eSwatini"];
export const slowCountry = (c: string) => !EASY_BORDERS.includes(c);
export const slowBorder = (countries: string[]) => countries.some(slowCountry);
/** What is left of `km` on a day through these countries (null: no border). Once, however many crossings. */
export function borderDayKm(km: number, countries: string[] | null | undefined): number {
  if (!countries) return km;
  const half = Math.round(km / 2);
  return Math.max(50, slowBorder(countries) ? half : Math.max(half, km - 100));
}

/**
 * Fuel stops closer together in the African countries beyond those borders (Jesse, Dec 26): refuel after about two thirds of the
 * bike's normal distance, so that a station that is dry or closed still leaves fuel to reach another one.
 */
export const closerKm = (refuelKm: number) => Math.round((refuelKm * 2) / 30) * 10;

/** Leisurely pace (Jesse, Dec 25): 60% of the bike's daily limit. */
export const LEISURELY = 0.6;
export const paceKm = (km: number, pace?: string | null) => (pace === "leisurely" ? Math.round(km * LEISURELY) : km);

/**
 * A leisurely day may run this many km over to reach a good town (Jesse, Dec 26: 406 km to Bloemfontein on a 360 km pace,
 * not two short days), but never past the bike's normal limit. `limit` is the leisurely one.
 */
export const STRETCH_KM = 50;
export const stretchKm = (limit: number, pace?: string | null) => (pace === "leisurely" ? Math.min(STRETCH_KM, Math.round(limit / LEISURELY) - limit) : 0);

/** "ok" (within limit or no plan), "accepted" (rider accepted it), "over" (can accept), "far" (too far over to accept). */
export function limitState(leg: Pick<Leg, "mode" | "fuel" | "over_ok_km">, dayKm: number): "ok" | "accepted" | "over" | "far" {
  if (leg.mode === "car" || leg.mode === "air" || !leg.fuel || leg.fuel.route_km <= dayKm) return "ok";
  const over = leg.fuel.route_km - dayKm;
  if (over > ACCEPT_OVER_KM) return "far";
  return leg.over_ok_km != null && leg.fuel.route_km <= leg.over_ok_km ? "accepted" : "over";
}

/** On the route: within this many metres of the road. Jesse (Dec 22): a detour of 1.5 km or less (750 m each way)
 * counts as beside the road, like Kroonstad Ultra City on the N1; a stop further out is used only when nothing closer is in range.
 * The detour is never shown (Jesse, Dec 25), but it still counts when choosing a stop. */
export const ON_ROUTE_M = 750;

/**
 * Twisty or mountainous days (Jesse, Dec 23): the app suggests a lower limit, which the rider accepts or not:
 * 30% off when part of the day is twisty, 60% off when most of it is. Cut-offs (Claude's, checked on real roads):
 * "partly" from 12% of the day's km on twisty road, "fully" from 30% (Maseru-Mokhotlong is 36%).
 */
export const TWISTY = { part: { share: 0.12, off: 0.3 }, full: { share: 0.3, off: 0.6 } } as const;
export function twistyLevel(fuel: { route_km: number; twisty_km?: number } | null | undefined): { level: "part" | "full"; share: number } | null {
  if (!fuel?.twisty_km || !fuel.route_km) return null;
  const share = fuel.twisty_km / fuel.route_km;
  return share >= TWISTY.full.share ? { level: "full", share } : share >= TWISTY.part.share ? { level: "part", share } : null;
}
