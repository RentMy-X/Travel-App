import type { Leg } from "./types";
import type { Units } from "./units";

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
export type Pace = "leisurely" | "longer" | "own";
export const paceKm = (km: number, pace?: string | null, own?: number | null) => (pace === "leisurely" ? Math.round(km * LEISURELY) : pace === "own" && own ? Math.min(km, own) : km);

/**
 * Slow travel (Jesse, Dec 27): the rider's own most km a day, for a trip or for one day. What comes off a day for a border, a visit or
 * twisty road comes off the bike's limit, and the lower of the two counts: a short day has time for it. Up to a tenth over isn't marked.
 */
export const OWN_LEAST = 50;
export const OWN_OVER = 0.1;
export const ownMost = (own: number) => Math.round(own * (1 + OWN_OVER));
/** What is wrong with a maximum the rider filled in, or null. `most`: the bike's own limit. Compared as the rider sees them: 280 miles is fine where the limit of 450 km shows as 280 miles. */
export const ownWrong = (own: unknown, most: number, u: Units): string | null =>
  Number.isInteger(own) && u.n(own as number) >= u.n(OWN_LEAST) && u.n(own as number) <= u.n(Math.max(OWN_LEAST, most)) ? null : `Fill in a maximum from ${u.span(OWN_LEAST, Math.max(OWN_LEAST, most))}.`;

/**
 * A leisurely day may run this many km over to reach a good town (Jesse, Dec 26: 406 km to Bloemfontein on a 360 km pace,
 * not two short days), but never past the bike's normal limit. `limit` is the leisurely one.
 */
export const STRETCH_KM = 50;
export const stretchKm = (limit: number, pace?: string | null) => (pace === "own" ? ownMost(limit) - limit : pace === "leisurely" ? Math.min(STRETCH_KM, Math.round(limit / LEISURELY) - limit) : 0);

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
 * Twisty days are shorter by themselves (Jesse, Dec 26), with an Undo: from 5% of the day's km on twisty road, the limit drops by
 * twice that share, at most 60%. So 15% twisty is 30% off, and 30% (Maseru-Mokhotlong is 36%) is 60% off.
 */
const TWISTY_FROM = 0.05, TWISTY_MOST = 0.6;
/** The share of the day's km on twisty road, and the share of the limit that comes off for it. Null when it doesn't count. */
export function twistyCut(fuel: { route_km?: number; twisty_km?: number } | null | undefined): { share: number; off: number } | null {
  if (!fuel?.twisty_km || !fuel.route_km) return null;
  const share = fuel.twisty_km / fuel.route_km;
  return share >= TWISTY_FROM ? { share, off: Math.min(TWISTY_MOST, share * 2) } : null;
}
/** The rider took the lower limit back, for the road the day has now. */
export const twistyKept = (l: { twisty_choice?: string | null; twisty_for?: number | null; fuel?: { route_km?: number } | null }) =>
  l.twisty_choice === "keep" && l.twisty_for != null && Number(l.twisty_for) === l.fuel?.route_km;

/** Riding hours a day without stops and borders (Jesse, Dec 26). Each rider can change it in Settings. How they are worked out: lib/hours.ts. */
export const RIDE_HOURS = 6;
/** The hours are an estimate, so a day this little over isn't too long. */
export const HOURS_SLACK = 0.25;
/** How far a day may go to another end without being too long: the limit, with the slack on the hours when those run out first. */
export function reachOf(lim: { km: number; longKm?: number; hours?: { max: number; km: number } }): number {
  const km = lim.longKm ?? lim.km;
  return lim.hours && km >= lim.hours.km ? Math.round(km * (1 + HOURS_SLACK / lim.hours.max)) : km;
}
/** The way home is offered a little further than that too, as far as the rider may accept the day (Jesse, Dec 27: 549 km home, only a town 11 km before it was offered). */
export const homeReach = (lim: Parameters<typeof reachOf>[0]) => Math.max(reachOf(lim), lim.longKm ? 0 : lim.km + ACCEPT_OVER_KM);
/** "9½ hours", "6 hours", "1 hour": to the nearest half hour, because it is an estimate. */
export function hoursText(h: number): string {
  const n = Math.max(1, Math.round(h * 2)), whole = Math.floor(n / 2);
  return `${whole || ""}${n % 2 ? "½" : ""} ${n <= 2 ? "hour" : "hours"}`;
}

/** Nights the app looks for on one trip (Dec 26). Each takes about ten seconds and dozens of the day's 3,000 free map credits. */
export const MAX_NIGHTS = 40;
