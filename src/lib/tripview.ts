import { sql } from "./db";
import { getWeather } from "./weather";
import { clothingFor, hasSupport, laundryDays, loadTrip, syncClothing } from "./trips";
import type { ClothingRule } from "./types";
import { me } from "./riders";
import { units } from "./myUnits";

/** One clothing item as it is on the trip's packing list. */
export type ShownClothing = { id: number; name: string; qty: number; why: string };

/** Trip + weather (refreshed if stale) + clothing, with clothing synced into the packing list. */
export async function tripWithWeather(id: number) {
  const t = await loadTrip(id);
  if (!t) return null;
  const wx = await getWeather(t.trip, t.legs, t.stays);
  const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} and active`;
  const clothing = clothingFor(rules, t.trip, t.legs, wx.days, await laundryDays(), await units());
  if (t.trip.status !== "reviewed") await syncClothing(id, clothing.lines, hasSupport(t.trip, t.legs));
  // Show the clothing that is on the trip's packing list: hand-changed amounts as set, removed ones left out, and packed ones that the weather no longer asks for.
  // The database gives ids as text, so they are compared as text.
  const rows = await sql<{ rule_id: number; name: string; qty: number; qty_manual: boolean; removed: boolean }[]>`
    select rule_id, name, qty, qty_manual, removed from travel.trip_items where trip_id = ${id} and source = 'clothing' and rule_id is not null order by sort, id`;
  // Clothing the rider has as an own item is on the list once, with the rider's own amount.
  const own = new Map((await sql<{ n: string; qty: number }[]>`select lower(name) as n, qty from travel.trip_items where trip_id = ${id} and source in ('list', 'added') and not removed`).map((r) => [r.n, Number(r.qty)]));
  const byRule = new Map(rows.map((r) => [String(r.rule_id), r]));
  const worked = new Set(clothing.lines.map((l) => String(l.rule.id)));
  const lines: ShownClothing[] = [
    ...clothing.lines.flatMap(({ rule, qty, why }) => {
      const r = byRule.get(String(rule.id));
      const mine = r ? undefined : own.get(rule.name.toLowerCase());
      if (mine != null) return [{ id: rule.id, name: rule.name, qty: mine, why: "Your own item" }];
      return r?.removed ? [] : [{ id: rule.id, name: rule.name, qty: Number(r?.qty ?? qty), why: r?.qty_manual ? "Your own amount" : why }];
    }),
    ...rows.filter((r) => !r.removed && !worked.has(String(r.rule_id))).map((r) => ({ id: r.rule_id, name: r.name, qty: Number(r.qty), why: "On your packing list" })),
  ];
  /** What the app itself would pack, by clothing rule: to go back to after a change by hand. */
  const amounts = new Map(clothing.lines.map((l) => [String(l.rule.id), l.qty]));
  const whys = new Map(clothing.lines.map((l) => [String(l.rule.id), l.why]));
  return { ...t, weather: wx.days, weatherError: wx.error, clothing: { lines, amounts, whys, unknownWeather: clothing.unknownWeather } };
}
