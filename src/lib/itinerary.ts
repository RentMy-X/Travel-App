import { addDays } from "./dates";
import type { Direction, Mode, Place, TripMode } from "./types";

export type Draft = {
  kind: string;
  direction: Direction;
  mode: TripMode;
  carId: number | null;
  bikeId: number | null;
  start: Place | null;
  destination: Place | null;
  via: Place[];
  stops: { place: Place | null; nights: number }[]; // circular
  startDate: string;
  endDate: string;
  legModes: Mode[]; // mixed: one per leg
  legVehicles: (number | null)[]; // mixed: one per leg
  accommodation: string[]; // one per stay
  activities: string[];
  name: string;
};

export type DraftLeg = { seq: number; day: string; mode: Mode; vehicle_id: number | null; support_vehicle_id: number | null; from_place: Place; to_place: Place; via: Place[] };
export type DraftStay = { seq: number; place: Place; check_in: string; check_out: string };

/** Turn wizard answers into legs and overnight stays. Returns null while something is missing. */
export function buildItinerary(d: Draft): { legs: DraftLeg[]; stays: DraftStay[]; endDate: string } | null {
  if (!d.start || !d.startDate) return null;
  const via = d.via.filter((v) => v.name);
  const legs: Omit<DraftLeg, "mode" | "vehicle_id" | "support_vehicle_id">[] = [];
  const stays: DraftStay[] = [];
  let endDate = d.startDate;

  if (d.direction === "circular") {
    const stops = d.stops.filter((s) => s.place) as { place: Place; nights: number }[];
    if (!stops.length) return null;
    let day = d.startDate;
    let from = d.start;
    let pass: Place[] = []; // stops without a night: via points of that day's ride
    for (const s of stops) {
      if (s.nights > 0) {
        legs.push({ seq: legs.length, day, from_place: from, to_place: s.place, via: pass });
        stays.push({ seq: stays.length, place: s.place, check_in: day, check_out: addDays(day, s.nights) });
        day = addDays(day, s.nights);
        from = s.place;
        pass = [];
      } else pass.push(s.place);
    }
    legs.push({ seq: legs.length, day, from_place: from, to_place: d.start, via: pass });
    endDate = day;
  } else {
    if (!d.destination) return null;
    const back = d.direction === "sameday" ? d.startDate : d.endDate;
    legs.push({ seq: 0, day: d.startDate, from_place: d.start, to_place: d.destination, via });
    if (d.direction === "return" || d.direction === "sameday") {
      if (!back || back < d.startDate) return null;
      legs.push({ seq: 1, day: back, from_place: d.destination, to_place: d.start, via: [...via].reverse() });
      endDate = back;
      if (back > d.startDate) stays.push({ seq: 0, place: d.destination, check_in: d.startDate, check_out: back });
    } else if (d.endDate && d.endDate > d.startDate) {
      stays.push({ seq: 0, place: d.destination, check_in: d.startDate, check_out: d.endDate });
      endDate = d.endDate;
    }
  }

  const full: DraftLeg[] = legs.map((l, i) => {
    const mode: Mode = d.mode === "mixed" ? d.legModes[i] ?? "car" : d.mode;
    let vehicle_id: number | null = null;
    let support_vehicle_id: number | null = null;
    if (d.mode === "mixed") {
      vehicle_id = mode === "air" ? null : d.legVehicles[i] ?? (mode === "car" ? d.carId : d.bikeId);
      if (mode === "moto_support") support_vehicle_id = d.carId;
    } else if (mode === "car") vehicle_id = d.carId;
    else if (mode === "motorcycle") vehicle_id = d.bikeId;
    else if (mode === "moto_support") {
      vehicle_id = d.bikeId;
      support_vehicle_id = d.carId;
    }
    return { ...l, mode, vehicle_id, support_vehicle_id };
  });
  return { legs: full, stays, endDate };
}
