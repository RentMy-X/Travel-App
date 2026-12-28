/**
 * Kilometres or miles, and Celsius or Fahrenheit (Jesse, Dec 28). Only what a rider sees and types: the database, the planning, the
 * addresses and the Trip alerts app all stay in km and °C. On a server screen: `await units()` (lib/myUnits.ts); in the browser: `useUnits()`.
 */
export type UnitChoice = { dist: "km" | "mi"; temp: "C" | "F" };
export const METRIC: UnitChoice = { dist: "km", temp: "C" };
/** As it is kept in the rider's settings, under "units": "mi F". */
export const unitsKey = (c: UnitChoice) => `${c.dist} ${c.temp}`;
export const readUnits = (s: unknown): UnitChoice => {
  const [dist, temp] = String(s ?? "").split(" ");
  return { dist: dist === "mi" ? "mi" : "km", temp: temp === "F" ? "F" : "C" };
};

const MILE = 1.609344;
const NUM = String.raw`(\d[\d,]*(?:\.\d+)?)`, SPACE = "[ \u00a0]";
const BOTH = new RegExp(`${NUM}${SPACE}(to|and)${SPACE}${NUM}${SPACE}km(/h)?\\b`, "g"), ONE = new RegExp(`${NUM}${SPACE}km(/h)?\\b`, "g");

export type Units = ReturnType<typeof unitsFor>;
export function unitsFor(choice: UnitChoice) {
  const mi = choice.dist === "mi", f = choice.temp === "F";
  /** A distance in km as the whole number the rider sees. */
  const n = (km: number | string) => (mi ? Math.round(Number(km) / MILE) : Number(km));
  const word = (x: number) => (mi ? (x === 1 ? "mile" : "miles") : "km");
  const text = (x: number, comma = false) => `${comma ? x.toLocaleString("en-US") : x} ${word(x)}`;
  /** Typed by the rider, back to whole km. A mile is longer than a km, so the rider always sees the number they typed. */
  const toKm = (x: number) => (mi ? Math.round(x * MILE) : x);
  const deg = (c: number | string) => (f ? Math.round((Number(c) * 9) / 5 + 32) + 0 : Number(c));
  const degree = f ? "°F" : "°";
  const speed = (kmh: number) => (mi ? `${Math.round(kmh / MILE)} mph` : `${kmh} km/h`);
  return {
    choice, n, toKm, deg, speed,
    /** "km" or "miles", and "Kilometers" or "Miles" for a label. */
    unit: mi ? "miles" : "km", Name: mi ? "Miles" : "Kilometers",
    /** "380 km" or "236 miles". `comma`: "1,234 km". */
    d: (km: number | string, comma = false) => text(n(km), comma),
    /** How much further a is than b, from the numbers the rider sees, so that it always adds up on the screen. */
    gap: (a: number, b: number) => (mi && a > b && n(a) === n(b) ? "less than 1 mile" : text(n(a) - n(b))),
    /** "97 to 251 km". */
    span: (a: number, b: number, between = "to") => `${n(a)} ${between} ${text(n(b))}`,
    /** A part of the day's road: "From 97 to 251 km". Two ends that are the same mile are one place. */
    part: (a: number, b: number) => (!a ? (mi && !n(b) ? "Right from the start, less than 1 mile" : `Right from the start, to ${text(n(b))}`)
      : mi && n(a) === n(b) ? `At ${text(n(a))}` : `From ${n(a)} to ${text(n(b))}`),
    /** Typed in a field that showed `was` km: left alone, it stays exactly what it was. */
    typed: (x: number, was?: number | null) => (was != null && n(was) === x ? Number(was) : toKm(x)),
    /** Something close by, from metres: "300 m away", "0.2 miles away". */
    near: (m: number) => (!mi ? (m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m away` : `${(m / 1000).toFixed(1)} km away`)
      : m < 160 ? "less than 0.1 miles away" : `${(m / 1000 / MILE).toFixed(1)} miles away`),
    /** "14°" or "57°F". */
    t: (c: number | string) => `${deg(c)}${degree}`,
    /** "14–27°" or "57–81°F"; with `full` "14–27 °C" or "57–81 °F". */
    temps: (low: number, high: number, dash = "–", full = false) => `${deg(low)}${dash}${deg(high)}${full ? (f ? " °F" : " °C") : degree}`,
    /** A temperature the rider typed, back to °C. */
    toC: (x: number) => (f ? Math.round(((x - 32) * 50) / 9) / 10 : x),
    degree: f ? "°F" : "°C",
    /** Rain in inches comes with Fahrenheit. */
    rain: (mm: number) => (f ? `${Math.round(mm / 0.254) / 100} in` : `${mm} mm`),
    /** Wind from the forecast, in m/s. */
    wind: (ms: number) => (mi ? speed(ms * 3.6) : `${ms} m/s`),
    /** A sentence or a name that was saved with km in it: "near Laingsburg", "22 km from Parys", "Carry fuel for 310 km". Never for what a rider wrote. */
    say: (s: string) => (!mi ? s : s
      .replace(BOTH, (_, a, w, b, h) => (h ? `${n(num(a))} ${w} ${speed(num(b))}` : `${n(num(a))} ${w} ${text(n(num(b)), b.includes(","))}`))
      .replace(ONE, (_, a, h) => (h ? speed(num(a)) : text(n(num(a)), a.includes(","))))),
  };
}
const num = (s: string) => Number(s.replace(/,/g, ""));
