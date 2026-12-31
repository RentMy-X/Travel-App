import type { ItemConditions, Stay, Trip, WeatherDay } from "./types";
import type { Units } from "./units";

/** The packing list's own groups, in the order they are shown. A rider can add more; those come last. */
export const CATEGORIES = ["Documents", "Electronics", "Clothing", "Toiletries and health", "Shoes and extras", "Tools", "Camping"];

/**
 * Sleepwear and washing things, by name: not needed on a day trip (Jesse, Dec 28). Medication, sunscreen, lip balm, toilet paper and the
 * first-aid kit do come along, and so does anything a rider adds under another name.
 */
const OVERNIGHT = new Set(["sleepwear", "toiletry bag", "toothbrush & toothpaste", "deodorant", "shower gel/soap", "shampoo", "hairbrush", "facecloth & bag"]);
export const onlyOvernight = (name: string) => OVERNIGHT.has(name.trim().toLowerCase());

/** Camping, wherever the rider said it: for the whole trip, or for one of the nights (Jesse, Dec 30: one answer that counts everywhere). */
export const camps = (trip: Pick<Trip, "camping">, stays: Pick<Stay, "accommodation">[]) => !!trip.camping || stays.some((s) => s.accommodation === "Camping");

/**
 * Stands in the activities of an item or clothing rule when the rider removed the only activity it was for (Jesse, Dec 30): it is shown
 * under this name and packed whatever is planned, so nothing is left behind, until the rider chooses again. Its other rules stay.
 */
export const UNCATEGORIZED = "Uncategorized";
export const uncategorized = (i: { activities: string[] }) => i.activities.includes(UNCATEGORIZED);

const lower = (l: string[]) => l.map((a) => a.toLowerCase());
/** "hiking, gym or a day at the beach" */
export const orList = (l: string[]) => (l.length > 1 ? `${lower(l).slice(0, -1).join(", ")} or ${l.at(-1)!.toLowerCase()}` : lower(l).join(""));

/** The activities a clothing rule is for. Rules from before Dec 31 have the one activity where the weather stands. */
export const ruleActivities = (r: { activities?: string[]; cond: string; cond_value: string | null }): string[] =>
  r.activities?.length ? r.activities : r.cond === "activity" && r.cond_value ? [r.cond_value] : [];
/** Whether the plans of a trip ask for it: at least one of its activities, or it isn't tied to any. */
export const planned = (activities: string[], trip: string[]) => !activities.length || activities.includes(UNCATEGORIZED) || activities.some((a) => trip.includes(a));

export const isWeather = (cond: string): cond is "cold" | "hot" | "rain" => cond === "cold" || cond === "hot" || cond === "rain";
/** The days of a trip with the weather that something is for. */
export const weatherDays = (r: { cond: string; cond_value: string | null }, days: Pick<WeatherDay, "tmin" | "tmax" | "rain_chance" | "precip_mm">[]) => {
  const v = Number(r.cond_value);
  return days.filter((w) => (r.cond === "cold" ? (w.tmin ?? 99) < v : r.cond === "hot" ? (w.tmax ?? -99) > v : (w.rain_chance ?? 0) >= v || (w.precip_mm ?? 0) >= 2)).length;
};
/** "Above 25°", "Rain likely", or "All trips". */
export function weatherText(r: { cond: string; cond_value: string | null }, u: Units): string {
  const v = r.cond_value ?? "";
  return r.cond === "cold" ? `Below ${u.t(v)}` : r.cond === "hot" ? `Above ${u.t(v)}` : r.cond === "rain" ? "Rain likely" : r.cond === "kind" ? `${v} trips` : r.cond === "mode" ? "Some ways of travelling" : "All trips";
}

/** When an item comes along, in words. Empty: every trip. */
export function whenText(i: ItemConditions, u: Units): string {
  const trips = [i.border && "border trips", i.accommodations.includes("Camping") && "camping trips", ...i.accommodations.filter((a) => a !== "Camping").map((a) => `nights in ${a.toLowerCase()}`)].filter(Boolean) as string[];
  const own = i.activities.filter((a) => a !== UNCATEGORIZED);
  const parts = [isWeather(i.cond) && weatherText(i, u), uncategorized(i) ? UNCATEGORIZED : own.length > 0 && `when you plan ${orList(own)}`, trips.length > 0 && `${trips.join(", ")} only`, !i.bike_ok && "only with a support vehicle"].filter(Boolean).join(", ");
  return parts && parts[0].toUpperCase() + parts.slice(1);
}

/** The grey line under an item in My Settings. */
export const itemText = (i: ItemConditions & { name: string; default_location: string }, u: Units) =>
  [whenText(i, u), onlyOvernight(i.name) && "Not on day trips", i.bike_ok && i.default_location === "bike" && "Stays on the bike"].filter(Boolean).join(". ");

/** "3 for 2 days" for amounts that are less than a day per item. */
export function lastsText(days: number): string {
  if (days === 1) return "1 a day";
  if (days > 1) return `1 for every ${days} days`;
  const n = 1 / days;
  if (Math.abs(n - Math.round(n)) < 0.02) return `${Math.round(n)} a day`;
  for (const d of [2, 3, 4]) if (Math.abs(n * d - Math.round(n * d)) < 0.05) return `1 for every ${days} days (${Math.round(n * d)} for ${d} days)`;
  return `1 for every ${days} days`;
}

type Amount = { days_per_item: number | null; fixed: number; min_qty: number; max_qty: number | null };
type Rule = Amount & { name: string; cond: string; cond_value: string | null; activities?: string[] };
/** "1 for every 2 days", or "2 on every trip". */
export const amountText = (r: Amount) => (r.days_per_item != null ? lastsText(Number(r.days_per_item)) : `${amountFor(r, 1)} on every trip`);
/** "At least 1, at most 3" */
export const limitsText = (r: Amount) =>
  [r.min_qty > 0 && `at least ${r.min_qty}`, r.max_qty != null && `at most ${r.max_qty}`, r.days_per_item != null && r.fixed > 0 && `${r.fixed} extra`].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase()) || "No limits";
/** A clothing rule in one line. */
export function ruleText(r: Rule, u: Units): string {
  const acts = ruleActivities(r), days = r.days_per_item != null;
  const w = isWeather(r.cond) || r.cond === "kind" || r.cond === "mode" ? weatherText(r, u).toLowerCase().replace("°f", "°F") : "";
  return [days ? amountText(r) : w || acts.length ? `${amountFor(r, 1)}` : amountText(r), days && r.fixed > 0 && `plus ${r.fixed}`, w && (r.cond === "kind" ? `on ${w}` : w), acts.includes(UNCATEGORIZED) ? UNCATEGORIZED : acts.length > 0 && `when you plan ${orList(acts)}`,
    days && r.max_qty != null && `at most ${r.max_qty}`, onlyOvernight(r.name) && "not on day trips"].filter(Boolean).join(", ");
}

/** How many to pack for a number of days. The small margin keeps 7 days at 0.67 from rounding up on a hair. */
export const amountFor = (r: { days_per_item: number | null; fixed: number; min_qty: number; max_qty: number | null }, days: number): number => {
  const n = Math.max(r.min_qty, (r.days_per_item ? Math.ceil(days / Number(r.days_per_item) - 0.001) : 0) + r.fixed);
  return r.max_qty != null ? Math.min(n, r.max_qty) : n;
};
