import { borderCountries } from "./borders";
import { addDays, daysBetween } from "./dates";
import type { TownOption } from "./fuel";
import { haversineKm } from "./geo";
import { roadKey, type PlannedLeg, type PlannedStay } from "./newTrip";
import type { Place } from "./types";
import { cumulative, LATE_KM, nearestKm, offOf, visitShare } from "./visits";

type Pt = [number, number];
type Lookup = (line: Pt[], targetKm: number) => Promise<TownOption[]>;
const short = (n: string) => n.split(",")[0];

/** A visit on the way: where it is on the line, and the share of a day it takes. */
export type VisitAt = { at: number; off: number; place: Place };
/** A town for the night. `visit`: the rider gets there too late, so the visit is for the next morning. */
export type NightTown = TownOption & { visit?: VisitAt };

/**
 * Overnight towns along one stretch of road, so that every day stays within `limit` km (Jesse, Dec 25: no set itinerary).
 * The days are kept about equally long. The rest is worked out again after each town, because towns are never exactly
 * where a day should end. A day that crosses a border gets `borderOff` km less, and a visit takes its share of the day.
 * A visit that leaves almost no riding is not slept at by itself: the day goes on a little, and the app asks the rider.
 */
export async function townsAlong(line: Pt[], routeKm: number, limit: number, lookup: Lookup, avoid: string[], borderOff = 0, visits: VisitAt[] = [], morning = 0): Promise<NightTown[]> {
  const cum = cumulative(line);
  const total = cum[cum.length - 1] || 1;
  const scale = routeKm / total; // road km per km along the line
  const used = new Set(avoid.map(short));
  const part = (a: number, b: number) => line.filter((_, i) => cum[i] >= a && cum[i] <= b);
  const out: NightTown[] = [];
  let pos = 0, early = morning; // `early`: the share of the day a visit before leaving takes
  for (let guard = 0; guard < 40; guard++) {
    const crosses = borderOff > 0 && !!borderCountries(part(pos, pos + limit / scale));
    const day = Math.max(50, limit - (crosses ? borderOff : 0));
    const left = (total - pos) * scale;
    const ahead = visits.filter((v) => (out.length ? v.at > pos : v.at >= pos));
    // Ride the day in thought, visit by visit.
    let spent = early * day, late: VisitAt | null = null, sleepAt: VisitAt | null = null, done = 0;
    for (const v of ahead) {
      const room = day - spent - (v.at - pos) * scale, cost = v.off * day;
      if (room < 0) break;
      const later = ahead.slice(done + 1).reduce((a, x) => a + x.off * day, 0);
      const finishes = (total - v.at) * scale + later <= room - cost;
      if (room - cost < LATE_KM && !finishes) {
        if (room < cost / 2) { sleepAt = v; break; }
        late = v;
      }
      spent += cost;
      done++;
      if (late) break;
    }
    if (sleepAt) {
      out.push({ name: sleepAt.place.name, lat: sleepAt.place.lat, lon: sleepAt.place.lon, km: sleepAt.at, fuel: false, visit: sleepAt });
      pos = sleepAt.at;
      early = sleepAt.off;
      continue;
    }
    if (!late && done === ahead.length && left <= day - spent) break;
    const from = late ? late.at : pos;
    const reach = late ? Math.max(day - spent - (late.at - pos) * scale, LATE_KM + 10) / scale : (Math.max(50, day - spent)) / scale;
    // Where an evenly shared day would end, visits counted in.
    let even = from + reach / 2;
    if (!late) {
      const effort = left + early * day + ahead.reduce((a, v) => a + v.off * day, 0);
      let budget = effort / Math.ceil(effort / day) - early * day;
      even = pos + budget / scale;
      for (const v of ahead.slice(0, done)) {
        const d = (v.at - pos) * scale;
        if (budget < d) break;
        budget = Math.max(d + 25, budget - v.off * day);
        even = pos + budget / scale;
      }
    }
    let pick: NightTown | undefined;
    // The even split first; if nothing suitable is there, further out, then closer by.
    for (const target of [even, from + reach * 0.9, from + reach * 0.6, from + reach * 0.35]) {
      const opts = (await lookup(line, target)).filter((t) => !used.has(short(t.name)) && t.km > from + (late ? 0 : reach * 0.25) && t.km <= from + reach && total - t.km > 15 / scale);
      if (opts.length) { pick = opts[0]; break; }
    }
    // Nothing within reach: the nearest town past it, and the day screen will say it is too long.
    if (!pick) {
      const past = (await lookup(line, from + reach * 1.25)).filter((t) => !used.has(short(t.name)) && t.km > from + reach && total - t.km > 15 / scale).sort((a, b) => a.km - b.km);
      if (!past.length) break;
      pick = past[0];
    }
    used.add(short(pick.name));
    out.push(pick);
    pos = pick.km;
    early = 0;
  }
  return out;
}

/** Split each ride into days with a night in the towns found, and move the dates along. */
export async function withTowns(
  legs: PlannedLeg[], stays: PlannedStay[], trip: { direction: string; start: string; end: string; undated: boolean },
  limit: number, route: (points: Place[]) => Promise<{ line: Pt[]; route_km: number }>, lookup: Lookup, borderOff = 0,
): Promise<{ legs: PlannedLeg[]; stays: PlannedStay[]; end: string; gaps: number }> {
  // The towns for each ride. The same road back uses the same towns the other way round.
  const found = new Map<string, { from: string; towns: Place[]; cut: Place[][] }>();
  let gaps = 0; // roads with fewer towns than the limit asks for
  const split: { towns: Place[]; via: Place[][] }[] = [];
  for (const [n, l] of legs.entries()) {
    if (l.fixed) { split.push({ towns: [], via: [l.via] }); continue; }
    // With visits, the same road the other way round is a different ride.
    const k = `${roadKey(l)}${visitShare(l) ? `#${n}` : ""}`;
    let f = found.get(k);
    if (!f) {
      const r = await route([l.from, ...l.via, l.to]);
      const cum = cumulative(r.line);
      const along = l.via.map((place) => ({ place, at: nearestKm(r.line, cum, place) }));
      const visits = along.filter((v) => v.place.visit).map((v) => ({ ...v, off: offOf(v.place) })).sort((a, b) => a.at - b.at);
      const towns = await townsAlong(r.line, r.route_km, limit, lookup, [l.from.name, l.to.name, ...l.via.map((v) => v.name)], borderOff, visits, offOf(l.from));
      if (towns.length < Math.ceil(r.route_km / limit) - 1) gaps++;
      const cut: Place[][] = Array.from({ length: towns.length + 1 }, () => []);
      for (const v of along) {
        if (towns.some((t) => t.visit?.place === v.place)) continue; // slept there, visited the next morning
        const d = towns.findIndex((t) => t.km >= v.at);
        cut[d < 0 ? towns.length : d].push(v.place);
      }
      f = { from: `${l.from.lat},${l.from.lon}`, towns: towns.map((t) => ({ name: t.name, lat: t.lat, lon: t.lon, ...(t.visit ? { visit: t.visit.place.visit } : {}) })), cut };
      found.set(k, f);
    }
    const same = f.from === `${l.from.lat},${l.from.lon}`;
    split.push(same ? { towns: f.towns, via: f.cut } : { towns: [...f.towns].reverse(), via: [...f.cut].reverse().map((v) => [...v].reverse()) });
  }

  const extra = split.reduce((a, s) => a + s.towns.length, 0);
  // The destination is the night furthest from the start; other towns keep the nights the rider gave them.
  const far = (s: PlannedStay) => haversineKm([legs[0].from.lat, legs[0].from.lon], [s.place.lat, s.place.lon]);
  const dest = stays.reduce<PlannedStay | null>((a, s) => (!a || far(s) > far(a) ? s : a), null);
  const outLegs: PlannedLeg[] = [], outStays: PlannedStay[] = [];
  let day = trip.start;
  legs.forEach((l, i) => {
    const { towns, via } = split[i];
    let from = l.from;
    towns.forEach((t, k) => {
      const place = { name: t.name, lat: t.lat, lon: t.lon };
      outLegs.push({ day, from, to: place, via: via[k] });
      outStays.push({ place, check_in: day, check_out: addDays(day, 1), added: true });
      day = addDays(day, 1);
      from = t;
    });
    outLegs.push({ day, from, to: l.to, via: via[towns.length] });
    const stay = stays.find((s) => s.check_in === l.day && s.place.name === l.to.name);
    if (!stay) return;
    let nights = daysBetween(stay.check_in, stay.check_out);
    // Fixed dates: the extra riding days come off the time at the destination, down to one night. Then the trip gets longer.
    if (trip.direction === "return" && !trip.undated && stay === dest) nights = Math.max(1, nights - extra);
    if (trip.direction === "oneway" && i === legs.length - 1) nights = Math.max(0, daysBetween(day, stay.check_out));
    if (!nights) return;
    outStays.push({ ...stay, check_in: day, check_out: addDays(day, nights) });
    day = addDays(day, nights);
  });
  return { legs: outLegs, stays: outStays, end: day, gaps };
}
