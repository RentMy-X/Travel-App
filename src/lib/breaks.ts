import { hoursText } from "./limits";

/**
 * Time for breaks on one day (a beta rider's wish; Jesse, Jan 1): the hours a day are time in the saddle, so breaks don't count towards
 * them. Riding and breaks together are compared with the daylight instead. Nothing else changes: no day is added and no night moves.
 */
export const BREAKS = [30, 60, 120] as const;
export const isBreak = (n: unknown): n is number => BREAKS.includes(n as (typeof BREAKS)[number]);
export const breakText = (min: number) => (min < 60 ? `${min} minutes` : hoursText(min / 60));

/** What a day takes besides the breaks of this ride. `ride`: null while it isn't planned. `light`: null without dates. */
export type DayTime = { ride: number | null; other: number; plus: string; light: number | null; date: string };

/** Does the day fit the daylight with these breaks? In half hours, as the rider sees them, so that the sum always adds up. */
export function dayFits(d: DayTime, min: number): { late: boolean; title: string; text: string } {
  const half = (h: number) => Math.max(1, Math.round(h * 2)) / 2;
  if (d.ride == null) return { late: false, title: "This day is not planned yet", text: "Once it is, the app compares your riding and breaks with the daylight." };
  const ride = half(d.ride), breaks = (min + d.other) / 60, all = ride + breaks;
  const sum = breaks ? `About ${hoursText(ride)} of riding and ${breakText(min + d.other)} of breaks make ${hoursText(all)}, plus ${d.plus}.` : `About ${hoursText(ride)} of riding, plus ${d.plus}.`;
  if (d.light == null) return { late: false, title: "No dates yet", text: `${sum} Once your trip has dates, the app compares this with the daylight.` };
  const light = d.light === 0 ? 0 : half(d.light), late = all >= light;
  const sky = d.light === 0 ? `On ${d.date} the sun doesn't come up here.` : d.light === 24 ? `On ${d.date} it is light all day here.` : `On ${d.date} it is light for about ${hoursText(light)} here.`;
  return { late, title: !late ? "Enough daylight" : all > light ? "Longer than the daylight" : "As long as the daylight", text: `${sum} ${sky}` };
}
