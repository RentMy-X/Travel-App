import { sql } from "./db";
import { getWeather } from "./weather";
import { clothingFor, hasSupport, laundryDays, loadTrip, syncClothing } from "./trips";
import type { ClothingRule } from "./types";
import { me } from "./riders";

/** Trip + weather (refreshed if stale) + clothing, with clothing synced into the packing list. */
export async function tripWithWeather(id: number) {
  const t = await loadTrip(id);
  if (!t) return null;
  const wx = await getWeather(t.trip, t.legs, t.stays);
  const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} and active`;
  const clothing = clothingFor(rules, t.trip, t.legs, wx.days, await laundryDays());
  if (t.trip.status !== "reviewed") await syncClothing(id, clothing.lines, hasSupport(t.trip, t.legs));
  // Show the trip's actual clothing amounts: hand-changed ones as set, removed ones left out.
  const rows = await sql<{ rule_id: number; qty: number; removed: boolean }[]>`
    select rule_id, qty, removed from travel.trip_items where trip_id = ${id} and source = 'clothing' and rule_id is not null`;
  const byRule = new Map(rows.map((r) => [Number(r.rule_id), r]));
  clothing.lines = clothing.lines
    .filter((l) => !byRule.get(l.rule.id)?.removed)
    .map((l) => ({ ...l, qty: Number(byRule.get(l.rule.id)?.qty ?? l.qty) }));
  return { ...t, weather: wx.days, weatherError: wx.error, clothing };
}
