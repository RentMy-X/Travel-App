import { addDays, daysBetween, UNDATED_START } from "./dates";
import type { Pace } from "./limits";
import type { Direction, Mode, Place, RoadLike, TripMode, Visit } from "./types";

/** What the rider fills in on Plan a trip (components/PlanTrip.tsx). */
/** `visit`: without a night, how long the rider stops there. `back`: a town on the way there that is also on the way back. */
export type PlanStop = { place: Place | null; nights: number; visit?: Visit; back?: boolean };
export type TripPlan = {
  shape: "return" | "loop" | "oneway";
  start: Place | null; destination: Place | null;
  via: PlanStop[]; // towns to visit, ride through or sleep in on the way there (only when the app suggests the other towns)
  suggest: boolean; // the app finds the overnight towns; otherwise the rider's own stops
  there: PlanStop[]; // own stops before the destination, when the app suggests none
  back: PlanStop[]; // stops only on the way back
  loop: PlanStop[]; // the places on a loop
  bikeId: number | null; pace: Pace;
  ownKm: number | null; // with pace "own": the most km a day
  dated: boolean; startDate: string;
  endDate: string; // back home, or (one way) staying until; "" = not given
  stayNights: number; // without dates: nights at the destination of a return trip
  month: number | null;
  group: boolean; camping: boolean | null; // null: no night away was planned, so it wasn't asked
  support: boolean; // a support vehicle comes along; which one doesn't matter (Jesse, Dec 27)
  name: string;
};

/** A `fixed` ride is not split into days. */
export type PlannedLeg = { day: string; from: Place; to: Place; via: Place[]; fixed?: boolean;
  /** Set only when a change to one day gives a ride its own maximum (null: none), or its own kind of road. */
  own?: number | null; road?: RoadLike | null };
/** `fixed`: the day of arrival this place has to keep (lib/fixedDays.ts). */
export type PlannedStay = { place: Place; check_in: string; check_out: string; added: boolean; fixed?: string };
export type Planned = { direction: Direction; mode: TripMode & Mode; start: string; end: string; legs: PlannedLeg[]; stays: PlannedStay[] };

const filled = (list: PlanStop[]) => list.filter((s): s is PlanStop & { place: Place } => !!s.place);
/** A stop without a night, as a place on the day's road. */
const passing = (s: PlanStop & { place: Place }): Place => (s.visit ? { ...s.place, visit: s.visit } : s.place);

/** The rider's answers as riding days and nights. Null while a place or date is missing, or the dates run backwards. */
export function buildPlan(p: TripPlan): Planned | null {
  if (!p.start) return null;
  const start = p.dated ? p.startDate : UNDATED_START;
  if (!start) return null;
  const mode = p.support ? "moto_support" : "motorcycle";
  const legs: PlannedLeg[] = [];
  const stays: PlannedStay[] = [];
  let day = start, from = p.start, pass: Place[] = [];
  const ride = (to: Place) => { legs.push({ day, from, to, via: pass }); from = to; pass = []; };
  // A stop without a night is a place to ride through on that day.
  const sleep = (s: PlanStop & { place: Place }) => {
    if (s.nights < 1) { pass.push(passing(s)); return; }
    ride(s.place);
    stays.push({ place: s.place, check_in: day, check_out: addDays(day, s.nights), added: false });
    day = addDays(day, s.nights);
  };

  if (p.shape === "loop") {
    const stops = filled(p.loop);
    if (!stops.length) return null;
    stops.forEach(sleep);
    ride(p.start);
    return { direction: "circular", mode, start, end: day, legs, stays };
  }

  if (!p.destination) return null;
  // A town on the way there is only on the way back too when the rider says so (Jesse, Dec 26): then for one night, the same visit, or to ride through.
  const there = p.suggest ? filled(p.via) : filled(p.there);
  const again = there.filter((s) => s.back).reverse().map((s) => ({ place: p.suggest ? { ...s.place, back: true } : s.place, nights: Math.min(1, s.nights), visit: s.visit }));
  const only = filled(p.back).map((s) => (p.suggest ? { ...s, place: { ...s.place, back: true } } : s));
  // Towns from the way there and towns only on the way back: in the order of riding away from the destination.
  const dest = p.destination, away = (s: { place: Place }) => Math.hypot(s.place.lat - dest.lat, (s.place.lon - dest.lon) * Math.cos((dest.lat * Math.PI) / 180));
  const back = again.length && only.length ? [...again, ...only].sort((a, b) => away(a) - away(b)) : [...again, ...only];
  if (p.shape === "oneway") {
    there.forEach(sleep);
    ride(p.destination);
    if (p.dated && p.endDate && p.endDate < start) return null;
    if (p.dated && p.endDate > day) {
      stays.push({ place: p.destination, check_in: day, check_out: p.endDate, added: false });
      day = p.endDate;
    }
    return { direction: "oneway", mode, start, end: day, legs, stays };
  }

  if (p.dated && (!p.endDate || p.endDate < start)) return null;
  const others = [...there, ...back].reduce((a, s) => a + s.nights, 0);
  // With dates, the nights that are left are spent at the destination; at least one, unless it is a day trip.
  const wanted = p.dated ? daysBetween(start, p.endDate) - others : p.stayNights;
  const nights = p.dated && others > 0 ? Math.max(1, wanted) : Math.max(0, wanted);
  if (nights === 0 && others === 0) {
    pass = there.map(passing);
    ride(p.destination);
    pass = back.map(passing);
    ride(p.start);
    return { direction: "sameday", mode, start, end: start, legs, stays };
  }
  there.forEach(sleep);
  sleep({ place: p.destination, nights });
  back.forEach(sleep);
  ride(p.start);
  return { direction: "return", mode, start, end: day, legs, stays };
}

/** Riding days a stretch will take, before the towns are known: towns are never spaced perfectly, so not quite the full limit. */
export const daysFor = (km: number, limit: number, stretch = 0) => (km <= limit + stretch ? 1 : Math.ceil(km / (limit * 0.93)));

export type RoadLeg = { from: Place; to: Place; via: Place[] };
const key = (ps: Place[]) => ps.map((p) => `${p.lat},${p.lon}`).join("|");
/** The same road for two rides, whichever way it is ridden. */
export const roadKey = (l: RoadLeg) => { const ps = [l.from, ...l.via, l.to]; const a = key(ps), b = key([...ps].reverse()); return a < b ? a : b; };
