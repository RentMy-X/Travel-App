import { closerParts } from "./borders";
import { maybeSide } from "./sideRoad";
import { addDays, isUndated, today } from "./dates";
import { haversineKm } from "./geo";
import { shortFerry } from "./ferry";
import type { IconName } from "@/components/Icon";
import type { Leg } from "./types";
import { cumulative } from "./visits";

/**
 * Tips from riders (Jesse, Dec 25): anything helpful, tied to a spot. Fuel tips change the plan ("Closed" until someone
 * reports it open, "No fuel" for a week, "Good stop" is preferred when a day is planned); all others are only shown.
 */
export type TipType = "fuel" | "road" | "border" | "food" | "sleep" | "scenic" | "view" | "warning" | "other";
export type FuelStatus = "closed" | "nofuel" | "open" | "good";
export type Tip = {
  id: number; client_id: string; lat: number; lon: number; radius_m: number; accuracy_m: number | null; source: "gps" | "place";
  place: string | null; type: TipType | null; fuel_status: FuelStatus | null; note: string; spotted_at: string; has_photo: boolean;
  /** The rider's own tip, and whether other riders see it: an admin checks it first. */
  mine?: boolean; status?: "new" | "approved" | "rejected";
};

/** How many riders agree with a tip, of all who answered. */
export type AnswerTotals = { agree: number; total: number };
export const agreeText = ({ agree, total }: AnswerTotals) => (total ? `${agree} of ${total} ${total === 1 ? "rider agrees" : "riders agree"} (${Math.round((agree * 100) / total)}%)` : "No rider has answered yet");
export type DisputeReason = "gone" | "place" | "details" | "other";
export const DISPUTE: { reason: DisputeReason; label: string }[] = [
  { reason: "gone", label: "Not there any more" }, { reason: "place", label: "Wrong place on the map" }, { reason: "details", label: "The details are wrong" }, { reason: "other", label: "Something else" },
];
/** Where a tip was opened from, for the way back: a day or today's ride, and nothing else. */
export const tipBack = (from: unknown) => (typeof from === "string" && /^\/trips\/\d+\/(today|day\/\d+)$/.test(from) ? from : "/");

export const TIP_TYPES: { type: TipType; label: string; icon: IconName }[] = [
  { type: "fuel", label: "Fuel", icon: "fuel" },
  { type: "road", label: "Road", icon: "route" },
  { type: "border", label: "Border post", icon: "border" },
  { type: "food", label: "Food", icon: "food" },
  { type: "sleep", label: "Place to sleep", icon: "bed" },
  { type: "scenic", label: "Scenic route", icon: "scenic" },
  { type: "view", label: "Viewpoint", icon: "view" },
  { type: "warning", label: "Warning", icon: "warn" },
  { type: "other", label: "Other", icon: "tip" },
];
/**
 * The table travel.tips only allows the kinds of tip it started with. A scenic route is kept there as a viewpoint with this
 * radius (which means nothing for a viewpoint), until the table is next changed. Only `KIND` in tipsDb.ts and the saving
 * in api/tips know about it.
 */
export const SCENIC_RADIUS = 1001;
export const FUEL_LABEL: Record<FuelStatus, string> = { closed: "Closed", nofuel: "No fuel when I was there", good: "Good stop", open: "Open again" };
export const NO_FUEL_DAYS = 7;
/** A day passes a tip when it comes this close: far enough for a town centre beside a highway. */
export const TIP_KM = 5;

type Pt = { lat: number; lon: number };
export type Spot = Pt & { m: number };
const metres = (a: Pt, b: Pt) => haversineKm([a.lat, a.lon], [b.lat, b.lon]) * 1000;
/** Two taps count as one spot when they are within a minute and 300 m of each other. */
export const sameSpot = (a: Pt & { spotted_at: string }, b: Pt & { spotted_at: string }) => Math.abs(Date.parse(a.spotted_at) - Date.parse(b.spotted_at)) <= 60_000 && metres(a, b) <= 300;
/** South African date (UTC+2, no summer time) and time of day of a moment. */
const sa = (t: string) => new Date(Date.parse(t) + 2 * 3600000).toISOString();
export const tipDay = (t: Pick<Tip, "spotted_at">) => sa(t.spotted_at).slice(0, 10);
export const tipTime = (t: Pick<Tip, "spotted_at">) => sa(t.spotted_at).slice(11, 16);

export const tipIcon = (t: Pick<Tip, "type">): IconName => TIP_TYPES.find((x) => x.type === t.type)?.icon ?? "tip";
export const tipTitle = (t: Pick<Tip, "type" | "fuel_status">) =>
  t.type === "fuel" && t.fuel_status ? `Fuel: ${FUEL_LABEL[t.fuel_status].toLowerCase()}` : TIP_TYPES.find((x) => x.type === t.type)?.label ?? "Spot without details";

/** A "closed" or "no fuel" that a newer tip about the same station ("good stop", "open again") has replaced. */
export function replaced(t: Tip, tips: Tip[]): boolean {
  if (t.fuel_status !== "closed" && t.fuel_status !== "nofuel") return false;
  return tips.some((n) => (n.fuel_status === "open" || n.fuel_status === "good") && Date.parse(n.spotted_at) > Date.parse(t.spotted_at) && metres(n, t) <= t.radius_m);
}

/** Whether a "closed" or "no fuel" tip counts on this day. A trip without dates only knows about closed stations. */
export function blocks(t: Tip, day: string, tips: Tip[]): boolean {
  if (t.type !== "fuel" || replaced(t, tips)) return false;
  if (t.fuel_status === "closed") return true;
  return t.fuel_status === "nofuel" && !isUndated(day) && day >= tipDay(t) && day <= addDays(tipDay(t), NO_FUEL_DAYS);
}
export const blockedOn = (tips: Tip[], day: string): Spot[] => tips.filter((t) => blocks(t, day, tips)).map((t) => ({ lat: t.lat, lon: t.lon, m: t.radius_m }));
export const inSpot = (p: Pt, spots: Spot[]) => spots.some((s) => metres(s, p) <= s.m);

/** Stations riders called a good stop: preferred over others that fit the tank just as well. */
export const goodStops = (tips: Tip[]): Spot[] => tips.filter((t) => t.fuel_status === "good").map((t) => ({ lat: t.lat, lon: t.lon, m: t.radius_m }));

/** A day whose fuel stops need working out again: never planned, set aside after a tip, using a station that is out, or planned before stops came closer together in some countries (not today's ride). */
export function needsPlan(l: Pick<Leg, "fuel" | "fuel_at" | "day" | "mode"> & Partial<Pick<Leg, "from_place" | "to_place" | "via">>, tips: Tip[]): boolean {
  if (!l.fuel) return true;
  if (!l.fuel_at) return true;
  if (l.fuel.closer_km === undefined && l.day > today() && l.mode !== "car" && closerParts(l.fuel.line).length) return true;
  // Planned round by road before short ferries were used by themselves, and the rider hasn't chosen.
  if (l.fuel.ferry && !l.fuel.ferry.decided && shortFerry(l.fuel.ferry) && l.day > today()) return true;
  // A long side road the app didn't look for yet.
  if (l.day > today() && l.mode !== "car" && maybeSide(l)) return true;
  // Planned before the app looked further for fuel than the day's end.
  if (l.fuel.dest_fuel === false && l.fuel.dest_near === undefined && l.day > today()) return true;
  const out = blockedOn(tips, l.day);
  if (l.fuel.dest_near && inSpot(l.fuel.dest_near, out)) return true;
  return l.fuel.stops.some((s) => inSpot(s, out));
}
/** Changes with every fuel tip, so that a day is planned again for each one (see AutoPlan). */
export const fuelSig = (tips: Tip[]) => tips.filter((t) => t.type === "fuel").map((t) => `${t.id}${t.fuel_status}`).join(".");

/** The tips to show on a day, in riding order, with how far along the road they are. */
export function tipsOnDay(tips: Tip[], l: Pick<Leg, "fuel" | "day">): (Tip & { km: number })[] {
  const line = l.fuel?.line;
  if (!line?.length) return [];
  const cum = cumulative(line), scale = l.fuel!.route_km / (cum[cum.length - 1] || 1);
  return tips.flatMap((t) => {
    if (!t.type) return [];
    if ((t.fuel_status === "closed" || t.fuel_status === "nofuel") && !blocks(t, l.day, tips)) return [];
    if (t.fuel_status === "open" && !t.note) return [];
    let at = 0, best = Infinity;
    line.forEach((p, i) => { const d = haversineKm(p, [t.lat, t.lon]); if (d < best) { best = d; at = i; } });
    return best <= TIP_KM ? [{ ...t, km: Math.round(cum[at] * scale) }] : [];
  }).sort((a, b) => a.km - b.km);
}
