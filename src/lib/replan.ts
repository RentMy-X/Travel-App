import { addDays } from "./dates";
import { haversineKm } from "./geo";
import type { TownOption } from "./fuel";
import type { Leg, Place, Stay } from "./types";

/**
 * Plan a trip's overnight stops again for a bike's daily limit (Jesse, Dec 22).
 * Fixed: the trip start, the destination (furthest point, or the end of a one-way trip), stops of 2+ nights,
 * stops marked "keep", the last stop, and everything up to today on a trip that has started.
 * Only the 1-night stops between fixed stops move. The routes already planned are reused, so nothing is routed again here.
 */

export type Stop = {
  place: Place; nights: number; accommodation: string | null; added: boolean; keep: boolean;
  stayId: number | null; fixed: boolean; why?: string;
};
export type DayPlan = { from: string; to: string; km: number; via: Place[]; warn?: string; legId: number | null; isNew: boolean };
export type Choice = { key: "keep_start" | "keep_end" | "stay_longer" | "end_later" | "start_earlier"; label: string; start: string; end: string };
export type Replan = {
  limit: number;
  old: { ridingDays: number; longest: number; days: { label: string; km: number }[] };
  next: { ridingDays: number; longest: number; days: DayPlan[] };
  delta: number; // riding days gained (+) or saved (−)
  changed: boolean;
  warnings: string[];
  movable: { stayId: number; name: string; keep: boolean }[];
  choices: Choice[];
  destination: string;
  destStop: number; // index in `stops` of the destination, for "stay longer"
  /** What apply() needs: the new stops in order, with the legs between them. */
  stops: Stop[];
  legs: { from: Place; to: Place; via: Place[]; keepLegId: number | null }[];
  unplanned?: string;
};

type Pt = [number, number];
const ll = (p: Place): Pt => [p.lat, p.lon];
const short = (n: string) => n.split(",")[0];

/** A route line with each point's distance from its start (straight-line km between the ~1 km points). */
function measure(line: Pt[]): { pt: Pt; km: number }[] {
  const out: { pt: Pt; km: number }[] = [];
  let km = 0;
  line.forEach((pt, i) => {
    if (i) km += haversineKm(line[i - 1], pt);
    out.push({ pt, km });
  });
  return out;
}
const posOn = (m: { pt: Pt; km: number }[], p: Pt) => m.reduce((b, s) => (haversineKm(s.pt, p) < haversineKm(b.pt, p) ? s : b), m[0]).km;

export async function planStops(
  input: { start: string; end: string; direction: string; legs: Leg[]; stays: Stay[]; keepIds: string[] },
  limit: number,
  today: string,
  towns: (line: Pt[], targetKm: number) => Promise<TownOption[]>,
): Promise<Replan> {
  const legs = input.legs.filter((l) => l.mode !== "air");
  const stayAt = (l: Leg) => input.stays.find((s) => s.check_in === l.day && s.place.name === l.to_place.name);
  const nightsOf = (s: Stay | undefined) => (s ? Math.round((Date.parse(s.check_out) - Date.parse(s.check_in)) / 864e5) : 0);

  // The destination: the end of a one-way trip, else the stop furthest from the start.
  const from = legs[0].from_place;
  const destIdx = input.direction === "oneway" ? legs.length - 1
    : legs.reduce((bi, l, i) => (haversineKm(ll(from), ll(l.to_place)) > haversineKm(ll(from), ll(legs[bi].to_place)) ? i : bi), 0);

  const stops: Stop[] = legs.map((l, i) => {
    const s = stayAt(l);
    const nights = nightsOf(s);
    const keep = !!s && input.keepIds.includes(String(s.id));
    const why = i === legs.length - 1 ? "end" : i === destIdx ? "destination" : nights >= 2 ? `${nights} nights` : keep ? "kept" : l.day <= today ? "already ridden" : undefined;
    return { place: l.to_place, nights, accommodation: s?.accommodation ?? null, added: s?.added ?? true, keep, stayId: s ? s.id : null, fixed: !!why, why };
  });

  const oldDays = legs.map((l) => ({ label: `${short(l.from_place.name)} → ${short(l.to_place.name)}`, km: l.fuel?.route_km ?? 0 }));
  const base: Omit<Replan, "next" | "delta" | "changed" | "warnings" | "choices" | "stops" | "legs" | "destStop"> = {
    limit,
    old: { ridingDays: legs.length, longest: Math.max(0, ...oldDays.map((d) => d.km)), days: oldDays },
    movable: stops.filter((s) => s.stayId && (!s.fixed || s.keep)).map((s) => ({ stayId: s.stayId!, name: short(s.place.name), keep: s.keep })),
    destination: short(legs[destIdx].to_place.name),
  };
  const missing = legs.find((l) => !l.fuel?.line?.length);
  if (missing) {
    return { ...base, next: { ridingDays: 0, longest: 0, days: [] }, delta: 0, changed: false, warnings: [], choices: [], stops: [], legs: [], destStop: -1,
      unplanned: `${short(missing.from_place.name)} → ${short(missing.to_place.name)} isn't planned yet. Wait for Route planning to finish, then try again.` };
  }

  const newStops: Stop[] = [];
  const newLegs: Replan["legs"] = [];
  const days: DayPlan[] = [];
  const warnings: string[] = [];
  let segStart = 0; // first leg of the current stretch
  for (let i = 0; i < legs.length; i++) {
    if (!stops[i].fixed) continue;
    // Stretch: legs segStart..i, from the previous fixed point to this one.
    const seg = legs.slice(segStart, i + 1);
    const segFrom = seg[0].from_place;
    const segKm = seg.reduce((a, l) => a + l.fuel!.route_km, 0);
    const n = Math.max(1, Math.ceil(segKm / limit));
    const fine = seg.length === n && seg.every((l) => l.fuel!.route_km <= limit + (l.over_ok_km ? l.over_ok_km - limit : 0));
    if (fine || seg.length === 1 && n === 1) {
      seg.forEach((l, j) => {
        newLegs.push({ from: l.from_place, to: l.to_place, via: l.via, keepLegId: l.id });
        days.push({ from: short(l.from_place.name), to: short(l.to_place.name), km: l.fuel!.route_km, via: l.via, legId: l.id, isNew: false,
          warn: l.fuel!.route_km > limit && !l.over_ok_km ? `${l.fuel!.route_km - limit} km over the limit` : undefined });
        newStops.push(stops[segStart + j]);
      });
      segStart = i + 1;
      continue;
    }
    // One line for the whole stretch, with the old stops and via points on it so the new days follow the same roads.
    const line: Pt[] = seg.flatMap((l, j) => (j ? l.fuel!.line.slice(1) : l.fuel!.line));
    const m = measure(line);
    const lineKm = m[m.length - 1].km || 1;
    const scale = segKm / lineKm; // route km per line km
    const shape = seg.flatMap((l, j) => [...l.via, ...(j < seg.length - 1 ? [l.to_place] : [])]).map((p) => ({ p, at: posOn(m, ll(p)) }));

    let pos = 0;
    let prev = segFrom;
    for (let d = 0; d < n - 1; d++) {
      const left = lineKm - pos;
      const target = pos + Math.min(left / (n - d), limit / scale);
      const opts = await towns(line, target);
      const inReach = opts.filter((t) => t.km > pos + (limit / scale) * 0.4 && t.km <= pos + limit / scale && t.km < lineKm - 20);
      let pick = inReach[0];
      if (!pick) {
        pick = opts.filter((t) => t.km > pos + 20 && t.km < lineKm - 20).sort((a, b) => Math.abs(a.km - target) - Math.abs(b.km - target))[0];
        if (!pick) {
          warnings.push(`No town found within reach after ${short(prev.name)}. That stretch is left as it was.`);
          break;
        }
        warnings.push(`No town found within ${limit} km of ${short(prev.name)}. ${short(pick.name)} is the nearest; that day is about ${Math.round((pick.km - pos) * scale)} km.`);
      }
      const place: Place = { name: pick.name, lat: pick.lat, lon: pick.lon } as Place;
      const via = shape.filter((s) => s.at > pos + 2 && s.at < pick.km - 2).map((s) => s.p);
      newLegs.push({ from: prev, to: place, via, keepLegId: null });
      const km = Math.round((pick.km - pos) * scale);
      days.push({ from: short(prev.name), to: short(pick.name), km, via, legId: null, isNew: true, warn: km > limit ? `${km - limit} km over the limit` : undefined });
      newStops.push({ place, nights: 1, accommodation: null, added: true, keep: false, stayId: null, fixed: false });
      pos = pick.km;
      prev = place;
    }
    const end = legs[i].to_place;
    const via = shape.filter((s) => s.at > pos + 2).map((s) => s.p);
    const km = Math.round((lineKm - pos) * scale);
    newLegs.push({ from: prev, to: end, via, keepLegId: null });
    days.push({ from: short(prev.name), to: short(end.name), km, via, legId: null, isNew: true, warn: km > limit ? `${km - limit} km over the limit` : undefined });
    newStops.push(stops[i]);
    segStart = i + 1;
  }

  // A rebuilt day that matches an old one exactly keeps its planned route and fuel stops.
  newLegs.forEach((nl, k) => {
    if (nl.keepLegId) return;
    const same = legs.find((l) => l.from_place.name === nl.from.name && l.to_place.name === nl.to.name);
    if (same) { nl.keepLegId = same.id; days[k].legId = same.id; days[k].isNew = false; days[k].km = same.fuel!.route_km; }
  });

  const delta = newLegs.length - legs.length;
  const changed = delta !== 0 || newLegs.some((nl, k) => nl.from.name !== legs[k]?.from_place.name || nl.to.name !== legs[k]?.to_place.name);
  const started = input.start <= today;
  const choices: Choice[] = [];
  const end = input.end;
  if (delta < 0) {
    const s = -delta;
    choices.push({ key: "keep_start", label: "Keep my start date, get home earlier", start: input.start, end: addDays(end, -s) });
    if (!started) choices.push({ key: "keep_end", label: "Keep my end date, leave later", start: addDays(input.start, s), end });
    const destPassed = legs[destIdx].day < today;
    if (!destPassed) choices.push({ key: "stay_longer", label: `Stay ${s} night${s > 1 ? "s" : ""} longer in ${base.destination}`, start: input.start, end });
  } else if (delta > 0) {
    choices.push({ key: "end_later", label: "Keep my start date, get home later", start: input.start, end: addDays(end, delta) });
    if (!started && addDays(input.start, -delta) >= today) choices.push({ key: "start_earlier", label: "Keep my end date, leave earlier", start: addDays(input.start, -delta), end });
  } else {
    choices.push({ key: "keep_start", label: "Use the new plan", start: input.start, end });
  }

  return {
    ...base,
    next: { ridingDays: newLegs.length, longest: Math.max(0, ...days.map((d) => d.km)), days },
    delta, changed, warnings, choices, stops: newStops, legs: newLegs, destStop: newStops.findIndex((s) => s.why === "destination"),
  };
}
