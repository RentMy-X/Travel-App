/** Sunrise and sunset worked out from the place and the date, without a service (the usual NOAA formula, a few minutes off at most). */
type Spot = { lat: number; lon: number };

/** Minutes from midnight UTC at which the sun comes up and goes down on this date; "up" or "down" where it does that all day. */
function sun(date: string, { lat, lon }: Spot): { rise: number; set: number } | "up" | "down" {
  const n = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${date.slice(0, 4)}-01-01T00:00:00Z`)) / 864e5);
  const g = ((2 * Math.PI) / 365) * (n + 0.5), rad = Math.PI / 180;
  const late = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const tilt = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const c = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(tilt)) - Math.tan(lat * rad) * Math.tan(tilt);
  if (c <= -1) return "up";
  if (c >= 1) return "down";
  const half = Math.acos(c) / rad, noon = 720 - 4 * lon - late;
  return { rise: noon - 4 * half, set: noon + 4 * half };
}

/** Hours of daylight for a ride on this date: from sunrise where it starts to sunset where it ends. */
export function daylightHours(date: string, from: Spot, to: Spot): number {
  const a = sun(date, from), b = sun(date, to);
  if (a === "down" || b === "down") return 0;
  if (a === "up" || b === "up") return 24;
  return Math.min(24, Math.max(0, (b.set - a.rise) / 60));
}
