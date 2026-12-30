import type { ItemConditions, Stay, Trip } from "./types";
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

/** When an item comes along, in words. Empty: every trip. */
export function whenText(i: ItemConditions): string {
  const on = [
    i.border && "border trips", i.accommodations.includes("Camping") && "camping trips",
    ...i.accommodations.filter((a) => a !== "Camping").map((a) => `nights in ${a.toLowerCase()}`),
    i.activities.length > 0 && i.activities.map((a) => a.toLowerCase()).join(" or "),
  ].filter(Boolean) as string[];
  const parts = [on.length > 0 && `${on.join(", ")[0].toUpperCase()}${on.join(", ").slice(1)} only`, !i.bike_ok && "Only with a support vehicle"].filter(Boolean);
  return parts.join(". ");
}

/** The grey line under an item in Settings. */
export const itemText = (i: ItemConditions & { name: string; default_location: string }) =>
  [whenText(i), onlyOvernight(i.name) && "Not on day trips", i.bike_ok && i.default_location === "bike" && "Stays on the bike"].filter(Boolean).join(". ");

/** "3 for 2 days" for amounts that are less than a day per item. */
export function lastsText(days: number): string {
  if (days === 1) return "1 a day";
  if (days > 1) return `1 for every ${days} days`;
  const n = 1 / days;
  if (Math.abs(n - Math.round(n)) < 0.02) return `${Math.round(n)} a day`;
  for (const d of [2, 3, 4]) if (Math.abs(n * d - Math.round(n * d)) < 0.05) return `1 for every ${days} days (${Math.round(n * d)} for ${d} days)`;
  return `1 for every ${days} days`;
}

type Rule = { name: string; days_per_item: number | null; fixed: number; max_qty: number | null; cond: string; cond_value: string | null };
/** A clothing rule in one line. */
export function ruleText(r: Rule, u: Units): string {
  const v = r.cond_value ?? "";
  const byDays = r.days_per_item != null;
  const n = byDays ? `${lastsText(Number(r.days_per_item))}${r.fixed ? `, plus ${r.fixed}` : ""}` : `${r.fixed}`;
  const on = byDays && Number(r.days_per_item) > 1 ? "" : " on days"; // "1 for every 3 days below 15°"
  const when = r.cond === "cold" ? (byDays ? `${on} below ${u.t(v)}` : ` if it goes below ${u.t(v)}`)
    : r.cond === "hot" ? (byDays ? `${on} above ${u.t(v)}` : ` if it goes above ${u.t(v)}`)
    : r.cond === "rain" ? (byDays ? `${on} when rain is likely` : " if rain is likely")
    : r.cond === "activity" ? ` if you plan: ${v.toLowerCase()}`
    : r.cond === "kind" ? ` on ${v.toLowerCase()} trips` : r.cond === "mode" ? " on some ways of travelling"
    : byDays ? "" : " for the whole trip";
  return `${n}${when}${byDays && r.max_qty != null ? `, at most ${r.max_qty}` : ""}${onlyOvernight(r.name) ? ", not on day trips" : ""}`;
}

/** How many to pack for a number of days. The small margin keeps 7 days at 0.67 from rounding up on a hair. */
export const amountFor = (r: { days_per_item: number | null; fixed: number; min_qty: number; max_qty: number | null }, days: number): number => {
  const n = Math.max(r.min_qty, (r.days_per_item ? Math.ceil(days / Number(r.days_per_item) - 0.001) : 0) + r.fixed);
  return r.max_qty != null ? Math.min(n, r.max_qty) : n;
};
