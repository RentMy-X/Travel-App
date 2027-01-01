import type { ItemRef } from "@/app/actions";
import { ruleActivities } from "./packing";
import type { ClothingRule, DefaultItem, TripItem } from "./types";

/** An item as its own screen shows it, whatever it is: an ordinary item, clothing that the app works out, or something only on one trip (no ref). */
export type ItemView = {
  ref: ItemRef | null; name: string; category: string; important: boolean; onBike: boolean;
  amount: { days_per_item: number | null; fixed: number; min_qty: number; max_qty: number | null };
  when: { cond: ClothingRule["cond"]; cond_value: string | null; activities: string[] };
  /** Not for clothing. */ trips: { border: boolean; camping: boolean; support: boolean } | null;
};
export const ofItem = (on: "own" | "default", i: DefaultItem): ItemView => ({
  ref: { on, id: Number(i.id) }, name: i.name, category: i.category, important: i.important, onBike: i.bike_ok && i.default_location === "bike",
  amount: { days_per_item: null, fixed: i.qty, min_qty: 1, max_qty: null }, when: { cond: i.cond, cond_value: i.cond_value, activities: i.activities },
  trips: { border: i.border, camping: i.accommodations.includes("Camping"), support: !i.bike_ok },
});
export const ofRule = (r: ClothingRule): ItemView => ({
  ref: { on: "clothes", id: Number(r.id) }, name: r.name, category: r.category, important: r.important, onBike: r.default_location === "bike",
  amount: { days_per_item: r.days_per_item == null ? null : Number(r.days_per_item), fixed: r.fixed, min_qty: r.min_qty, max_qty: r.max_qty },
  when: { cond: r.cond === "activity" ? "always" : r.cond, cond_value: r.cond === "activity" ? null : r.cond_value, activities: ruleActivities(r) }, trips: null,
});
export const ofRow = (r: TripItem): ItemView => ({
  ref: null, name: r.name, category: r.category, important: r.important, onBike: r.location === "bike", amount: { days_per_item: null, fixed: Number(r.qty), min_qty: 1, max_qty: null },
  when: { cond: "always", cond_value: null, activities: [] }, trips: null,
});
/** The last part of the address of an item's screen on a trip. */
export const itemKey = (r: Pick<TripItem, "id" | "item_id" | "rule_id">) => (r.rule_id ? `c${r.rule_id}` : r.item_id ? `i${r.item_id}` : `t${r.id}`);
