import type { ItemChange } from "@/app/actions";
import { UNCATEGORIZED } from "./packing";

type Was = { cond?: string; cond_value?: string | null; days_per_item?: number | null; accommodations?: string[]; /** false: only with a support vehicle */ bike_ok?: boolean };
const whole = (n: unknown) => Math.max(0, Math.round(Number(n) || 0));

/** What the choices on an item's screens become in the database, or what is wrong with them. The same for something new and something that is there. */
export function ruleFields(c: ItemChange, was: Was, clothes: boolean): { error?: string; v: Record<string, unknown> } {
  const v: Record<string, unknown> = {}, wrong = (error: string) => ({ error, v: {} });
  if (c.onBike != null) v.default_location = c.onBike ? "bike" : "bag";
  if (c.when) {
    const { cond } = c.when, weather = cond === "cold" || cond === "hot" || cond === "rain", value = parseFloat(String(c.when.cond_value ?? "").replace(",", "."));
    if (weather && !Number.isFinite(value)) return wrong("Type a number for the weather.");
    if (!weather && cond !== "always" && !(clothes && cond === was.cond && (cond === "kind" || cond === "mode"))) return wrong("Choose the weather.");
    v.cond = cond; v.cond_value = weather ? String(value) : cond === "always" ? null : was.cond_value;
    const acts = [...new Set(c.when.activities.map((a) => String(a).trim()).filter(Boolean))];
    v.activities = acts.length > 1 ? acts.filter((a) => a !== UNCATEGORIZED) : acts;
  }
  if (c.amount) {
    const days = c.amount.days == null ? null : Number(c.amount.days), qty = whole(c.amount.qty);
    if (days != null && !clothes) return wrong("Type how many you pack.");
    if (days != null && !(days > 0 && days <= 365)) return wrong("Type how many days one lasts, for example 2 or 0.5.");
    if (days == null && qty < 1) return wrong("Type how many you pack.");
    if (!clothes) v.qty = qty;
    else if (days == null) Object.assign(v, { days_per_item: null, per_day: 0, fixed: qty, min_qty: 1, max_qty: null });
    // From one number for every trip to days: that number was no extra.
    else Object.assign(v, { days_per_item: days, per_day: Math.round(10000 / days) / 10000, ...(was.days_per_item == null ? { fixed: 0, min_qty: 1, max_qty: null } : {}) });
  }
  if (c.limits && clothes) {
    const min = whole(c.limits.min), max = c.limits.max == null ? null : Math.max(1, whole(c.limits.max));
    if (max != null && max < min) return wrong("The largest amount can't be less than the smallest.");
    Object.assign(v, { min_qty: min, max_qty: max, fixed: whole(c.limits.extra) });
  }
  if (c.trips && !clothes) {
    const rest = (was.accommodations ?? []).filter((a) => a !== "Camping");
    Object.assign(v, { border: c.trips.border, bike_ok: !c.trips.support, accommodations: c.trips.camping ? [...rest, "Camping"] : rest });
  }
  // Only packed with a support vehicle: then it goes in the vehicle (Jesse, Jan 1).
  const vehicleOnly = !clothes && (c.trips ? c.trips.support : was.bike_ok === false);
  if (vehicleOnly && (c.trips || c.onBike != null)) v.default_location = "bag";
  return { v };
}
