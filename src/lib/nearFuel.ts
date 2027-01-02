import type { FuelPlan } from "./types";
import type { Units } from "./units";

/** Where a day ends without fuel, the app looks this many km further by road (Jesse, Jan 2 2027: Jacobsbaai has none, Vredenburg does). */
export const NEAR_FUEL_KM = 15;
/** Fuel this close before the day's end, on the way there, needs no detour: then the rider fills up on the way. */
export const ON_THE_WAY_KM = 30;

/** "in Vredenburg", "near Vredenburg", "at a Refueling Point 22 km from Vredenburg", from the name of a stop. */
export function fuelPlace(stopName: string): string {
  const t = stopName.split(" · ").pop() ?? "";
  return /^\d+ km from /.test(t) ? `at a Refueling Point ${t}` : !t || /^(Stop|Fuel station|Refueling Point)/.test(t) ? "at a Refueling Point" : /^near /i.test(t) ? `near ${t.slice(5)}` : `in ${t}`;
}

/** `where`: "in Jacobsbaai" or "there". "No fuel found in Jacobsbaai. The closest is near Vredenburg, 11 km away." In km: screens use the rider's own units with `u`. */
export function noFuelText(f: Pick<FuelPlan, "dest_near">, where: string, u?: Units): string {
  const n = f.dest_near, text = `No fuel found ${where}.${n ? ` The closest is ${fuelPlace(n.name)}, ${n.km} km away.` : ""}`;
  return u ? u.say(text) : text;
}

/** Km on the tank when the next day starts: nothing after a night with fuel, and the way back after filling up close by. */
export const tankAfter = (f: Pick<FuelPlan, "dest_fuel" | "dest_near" | "final_gap_km"> | null | undefined): number =>
  f?.dest_fuel !== false ? 0 : f.dest_near?.fill ? f.dest_near.km : f.final_gap_km;
/** Where the rider filled up for the next day, when that was close to the night's stop. */
export const filledAt = (f: Pick<FuelPlan, "dest_fuel" | "dest_near"> | null | undefined): string | null =>
  f?.dest_fuel === false && f.dest_near?.fill ? f.dest_near.name : null;
