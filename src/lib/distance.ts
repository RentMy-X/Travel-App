import { eachDay } from "@/lib/dates";
import type { Units } from "@/lib/units";

/**
 * The trip's distance line, as parts to join with ", ":
 * "1,234 km over 6 riding days", "average 206 km per riding day", "longest day 412 km",
 * once every riding day has its route planned and every night a stop. Otherwise "Trip planning not completed yet".
 */
export function distanceParts(
  legs: { day: string; mode: string; km: number | null | undefined }[],
  stays: { check_in: string; check_out: string }[],
  start: string,
  end: string,
  u: Units,
): string[] {
  const road = legs.filter((l) => l.mode !== "air");
  const nights = eachDay(start, end).slice(0, -1);
  const planned = road.length > 0 && road.every((l) => l.km != null) && nights.every((d) => stays.some((s) => s.check_in <= d && d < s.check_out));
  if (!planned) return ["Trip planning not completed yet"];
  const km = road.reduce((a, l) => a + Number(l.km), 0);
  const perDay = new Map<string, number>();
  for (const l of road) perDay.set(l.day, (perDay.get(l.day) ?? 0) + Number(l.km));
  const days = perDay.size;
  const d = (km: number) => u.d(Math.round(km), true);
  return [
    `${d(km)} over ${days} riding day${days === 1 ? "" : "s"}`,
    `average ${d(km / days)} per riding day`,
    `longest day ${d(Math.max(...perDay.values()))}`,
  ];
}
