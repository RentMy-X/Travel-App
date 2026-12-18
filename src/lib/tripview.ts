import { sql } from "./db";
import { getWeather } from "./weather";
import { clothingFor, hasSupport, laundryDays, loadTrip, syncClothing } from "./trips";
import type { ClothingRule } from "./types";

/** Trip + weather (refreshed if stale) + clothing, with clothing synced into the packing list. */
export async function tripWithWeather(id: number) {
  const t = await loadTrip(id);
  if (!t) return null;
  const wx = await getWeather(t.trip, t.legs, t.stays);
  const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules where active`;
  const clothing = clothingFor(rules, t.trip, t.legs, wx.days, await laundryDays());
  if (t.trip.status !== "reviewed") await syncClothing(id, clothing.lines, hasSupport(t.trip, t.legs));
  return { ...t, weather: wx.days, weatherError: wx.error, clothing };
}
