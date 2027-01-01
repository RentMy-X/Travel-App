import { crossings } from "./borders";
import type { DayTime } from "./breaks";
import { fmtDay, isUndated } from "./dates";
import { daylightHours } from "./daylight";
import type { DayLimit } from "./trips";
import type { Leg } from "./types";

/** All rides on the day of this one: a day trip has two. */
export function dayTime(legs: Leg[], leg: Leg, limitOf: (l: Leg) => DayLimit): DayTime {
  const rides = legs.filter((l) => l.day === leg.day), lims = rides.map(limitOf);
  const has = (on: boolean, what: string) => (on ? [what] : []);
  const plus = ["fuel stops", ...has(rides.some((l) => !!l.fuel && crossings(l.fuel).length > 0), "the border"), ...has(rides.some((l) => l.fuel?.ferry?.chosen === "ferry"), "the ferry"), ...has(lims.some((l) => !!l.visits), "your visit")];
  return {
    ride: lims.every((l) => l.hours) ? lims.reduce((a, l) => a + l.hours!.total, 0) : null,
    other: rides.reduce((a, l) => a + (String(l.id) === String(leg.id) ? 0 : l.break_min ?? 0), 0),
    plus: plus.length > 1 ? `${plus.slice(0, -1).join(", ")} and ${plus[plus.length - 1]}` : plus[0],
    light: isUndated(leg.day) ? null : daylightHours(leg.day, rides[0].from_place, rides[rides.length - 1].to_place),
    date: fmtDay(leg.day, { day: "numeric", month: "long" }),
  };
}
