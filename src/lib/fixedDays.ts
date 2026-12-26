import { addDays, daysBetween, fmtDay, isUndated } from "./dates";
import type { PlannedLeg, PlannedStay } from "./newTrip";
import type { Leg, Stay, Trip } from "./types";

/**
 * Fixed days (Jesse, Dec 26): the rider has to be in a place on exactly those days. When the route around it gets shorter or
 * longer, they stay: with dates the same dates, without dates the same day numbers. The app never moves them without asking.
 */
type T = { trip: Trip; legs: Leg[]; stays: Stay[] };
const short = (n: string) => n.split(",")[0];
const plural = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** "2 to 7 April", or without dates "days 6 and 7" (the nights there). */
export function stayDays(start: string, from: string, to: string): string {
  if (!isUndated(start)) {
    const month = (d: string) => fmtDay(d, { month: "long" }), day = (d: string) => fmtDay(d, { day: "numeric" });
    return month(from) === month(to) ? `${day(from)} to ${day(to)} ${month(to)}` : `${day(from)} ${month(from)} to ${day(to)} ${month(to)}`;
  }
  const a = daysBetween(start, from) + 1, n = daysBetween(from, to);
  return n < 2 ? `day ${a}` : `days ${a} ${n === 2 ? "and" : "to"} ${a + n - 1}`;
}

/** A fixed place, for the screens: its name, its days, and how those would read when moved. */
export type Fixed = { place: string; days: string; later: string; earlier: string };
const label = (start: string, s: Stay, n = 1): Fixed => ({
  place: short(s.place.name), days: stayDays(start, s.check_in, s.check_out),
  later: stayDays(start, addDays(s.check_in, n), addDays(s.check_out, n)), earlier: stayDays(start, addDays(s.check_in, -n), addDays(s.check_out, -n)),
});

/**
 * The fixed places a change around a ride could move: the first one the ride leads to (its own end included) and the last one it comes from.
 * `own`: the ride ends in a fixed place. `n`: by how many days, for the wording.
 */
export function fixedAround({ trip, stays }: Pick<T, "trip" | "stays">, leg: Pick<Leg, "day">, n = 1): { after: Fixed | null; before: Fixed | null; own: boolean } {
  const fixed = stays.filter((s) => s.fixed).sort((a, b) => a.check_in.localeCompare(b.check_in));
  const after = fixed.find((s) => s.check_in >= leg.day), before = fixed.filter((s) => s.check_in < leg.day).pop();
  return { after: after ? label(trip.start_date, after, n) : null, before: before ? label(trip.start_date, before, n) : null, own: after?.check_in === leg.day };
}

type Plan = { legs: PlannedLeg[]; stays: PlannedStay[]; end: string };
/** What the rider can choose when new towns make the way to a fixed place shorter (first three) or too long. */
export type FixChoice = "rest" | "stay" | "up" | "early" | "late";
export type FixAsk = { title: string; sub: string; options: { key: FixChoice; title: string; sub: string }[] };
export type Settled = Plan & { start: string };
type Need = { n: number; place: string; days: string; at: string };

/** The plan with its fixed places back on their days. `need` is filled with what has to be asked first. Null when a choice isn't possible. */
function settle(t: T, plan: Plan, now: string, choice: { spare?: "rest" | "stay" | "up"; lack?: "early" | "late" }, need: { spare?: Need; lack?: Need } = {}): (Settled & { restIn?: string; at?: string }) | null {
  const { start_date } = t.trip;
  const free = !isUndated(start_date) && start_date > now; // the day of leaving can still move
  let start = start_date, shift = 0, moved = 0, first = true, from = 0, restIn: string | undefined, at: string | undefined;
  const legs = plan.legs.map((l) => ({ ...l })), rides = legs.map((l) => plan.stays.find((s) => s.check_in === l.day && s.place.name === l.to.name));
  const stays = rides.map((s) => (s ? { ...s } : null));
  const push = (a: number, b: number, n: number) => {
    for (let k = a; k <= b; k++) {
      legs[k].day = addDays(legs[k].day, n);
      const s = stays[k];
      if (s) { s.check_in = addDays(s.check_in, n); s.check_out = addDays(s.check_out, n); }
    }
  };
  for (let i = 0; i < legs.length; i++) {
    push(i, i, shift);
    const s = stays[i];
    if (!s?.fixed) continue;
    const gap = daysBetween(s.check_in, addDays(s.fixed, moved));
    const about = (): Need => ({ n: Math.abs(gap), place: short(s.place.name), days: stayDays(start_date, s.fixed!, addDays(s.fixed!, daysBetween(s.check_in, s.check_out))), at: s.check_in });
    if (gap > 0 && first && free) { push(0, i, gap); start = addDays(start, gap); shift += gap; } // leave later
    else if (gap > 0) {
      need.spare ??= about();
      const how = choice.spare ?? "stay";
      if (how === "rest") {
        // The last night before it that isn't over yet; between two fixed places without one, longer in the first.
        let k = i - 1;
        while (k >= from && !(stays[k] && stays[k]!.check_out > now)) k--;
        if (k < from && !(k >= 0 && stays[k]?.fixed && stays[k]!.check_out > now)) return null;
        stays[k]!.check_out = addDays(stays[k]!.check_out, gap);
        restIn ??= short(stays[k]!.place.name);
        push(k + 1, i, gap);
        shift += gap;
      } else if (how === "stay") { s.check_out = addDays(s.check_out, gap); shift += gap; }
      else moved -= gap;
    } else if (gap < 0) {
      need.lack ??= about();
      const how = choice.lack ?? "late";
      if (how === "early") {
        if (!first || !free || addDays(start, gap) < now) return null;
        push(0, i, gap); start = addDays(start, gap); shift += gap;
      } else moved -= gap;
    }
    at ??= stayDays(start_date, s.check_in, s.check_out);
    first = false;
    from = i + 1;
  }
  return { legs, stays: stays.filter((s): s is PlannedStay => !!s), start, end: addDays(plan.end, shift), restIn, at };
}

/** New days for a trip, with every fixed place on its own days: leaving later goes by itself, anything else is asked (`ask`) until `pick` is given. */
export function keepFixed(t: T, plan: Plan, now: string, pick?: FixChoice): { plan: Settled; ask: FixAsk | null } | null {
  const need: { spare?: Need; lack?: Need } = {};
  const plain = settle(t, plan, now, {}, need)!;
  if (!need.spare && !need.lack) return { plan: plain, ask: null };
  // Both at once is rare: then only the days that are missing are asked about, and spare ones become rest days.
  const calm = settle(t, plan, now, { spare: "rest" }) ? "rest" as const : "stay" as const;
  const made = (k: FixChoice) => (k === "early" || k === "late" ? settle(t, plan, now, { spare: calm, lack: k }) : settle(t, plan, now, { spare: k }));
  const keys: FixChoice[] = need.lack ? ["early", "late"] : ["rest", "stay", "up"];
  if (pick) { const p = keys.includes(pick) ? made(pick) : null; return p && { plan: p, ask: null }; }
  const { n, place, days, at } = (need.lack ?? need.spare)!;
  const day = isUndated(at) ? `day ${daysBetween(t.trip.start_date, at) + 1}` : fmtDay(at, { day: "numeric", month: "long" });
  const options = keys.flatMap((key): FixAsk["options"] => {
    const p = made(key);
    if (!p) return [];
    switch (key) {
      case "rest": return [{ key, title: `Keep ${place} on ${days}`, sub: `${n === 1 ? "The extra day is a rest day" : `The ${n} extra days are rest days`} in ${p.restIn}` }];
      case "stay": return [{ key, title: `Stay ${plural(n)} longer in ${place}`, sub: `You arrive on ${day}` }];
      case "up": return [{ key, title: `Move ${place} ${plural(n)} earlier`, sub: `To ${p.at}, and the rest of the trip moves along` }];
      case "early": return [{ key, title: `Leave ${plural(n)} earlier`, sub: `On ${fmtDay(p.start, { weekday: "long", day: "numeric", month: "long" }).replace(",", "")}` }];
      case "late": return [{ key, title: `Arrive ${plural(n)} later in ${place}`, sub: `It moves to ${p.at}` }];
    }
  });
  return {
    plan: plain,
    ask: need.lack ? { title: `${place} is ${plural(n)} too far`, sub: `It is fixed on ${days}, and the way there takes longer now.`, options }
      : { title: `You can be in ${place} ${plural(n)} earlier`, sub: `It is fixed on ${days}. What do you want?`, options },
  };
}
