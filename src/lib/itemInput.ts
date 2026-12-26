import type { ItemInput } from "@/app/actions";
import type { DefaultItem } from "./types";

/** A saved item as the edit screen shows it. */
export function toInput(i: DefaultItem, inDefault = false): ItemInput {
  const camping = i.accommodations.includes("Camping");
  return {
    name: i.name, category: i.category, important: i.important, border: i.border, camping, support: !i.bike_ok, activities: i.activities,
    when: i.border || camping || !i.bike_ok || i.activities.length ? "some" : "all", onBike: i.default_location === "bike", qty: i.qty, toDefault: inDefault,
  };
}
