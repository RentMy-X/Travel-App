import { FAR_KM, HOURS_SLACK, hoursText, limitState, stretchKm } from "./limits";
import { crowKm, haversineKm } from "./geo";
import { lateVisit, samePlace } from "./visits";
import { appNight, askNewTowns, bigger, destination, passedAgain } from "./newTowns";
import { fixedAround, stayDays } from "./fixedDays";
import { daysBetween, fmtDay, iso, isUndated, restDays, today, tripDay } from "./dates";
import { camps } from "./packing";
import type { DayLimit, dayLimits } from "./trips";
import type { FuelPlan, Leg, Stay, Trip } from "./types";
import { shorterGravel } from "./gravel";
import type { Balance } from "@/components/BalanceDays";
import type { LaterEnd } from "@/components/ChangeEnd";
import type { Units } from "./units";

/** What the rider still has to decide on a riding day, worked out in one place so every screen says the same. */
export type Problem = "bike" | "unplanned" | "ferry" | "route" | "ferryTime" | "side" | "visit" | "long" | "balance";
type LimitOf = Awaited<ReturnType<typeof dayLimits>>;
type T = { trip: Trip; legs: Leg[]; stays: Stay[] };

export const short = (n: string) => n.split(",")[0];
/** What the app knows about gravel on the shorter roads of these days (gravel.ts shorterText), in one line. */
function gravelOf(days: FuelPlan[]): string {
  const all = days.map(shorterGravel), one = days.length === 1;
  if (all.some((x) => x.gravel)) return one ? " The shorter one has some gravel or dirt road." : " Some of the shorter ones have gravel or dirt road.";
  return all.some((x) => x.unknown) ? one && all[0].all ? " The road surface there isn't known." : " Not all of the road surface is known." : "";
}
/** What a day without a ride to another town is called (Jesse, Dec 26). */
export const restTitle = (town?: string) => `Rest / local riding${town ? ` in ${short(town)}` : ""}`;
/** The place part of a fuel stop's name, as a title: "Shell · near Laingsburg" is "Near Laingsburg". With `u` for the screen, a distance in it ("22 km from Parys") is in the rider's units. */
export const stopName = (name: string, u?: Units) => { const p = name.split(" · ").pop()!, n = u ? u.say(p) : p; return n[0].toUpperCase() + n.slice(1); };
export const dayNo = (start: string, d: string) => `Day ${daysBetween(start, d) + 1}`;
/** Whether there is a GPX file of a day's road: planned, and ridden on a motorcycle. */
export const hasRouteFile = (l: Pick<Leg, "mode" | "fuel">) => !!l.fuel && l.fuel.line.length > 1 && l.mode !== "air" && l.mode !== "car";
export const days = (n: number, word = "day") => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Where a day ends: an accepted short day is accepted for this place only (Jesse, Dec 27). */
export const endKey = (l: Leg) => `${l.to_place.lat},${l.to_place.lon}`;
/** Answers from before Dec 27 were saved with all places of the day and the one after it; they still hold while none of those changed. */
const oldKey = (a: Leg, b: Leg) => [a.from_place, ...a.via, a.to_place, ...b.via, b.to_place].map((p) => `${p.lat},${p.lon}`).join("|");
const withNext = (legs: Leg[], legId: number | string) => {
  const road = legs.filter((l) => l.mode !== "air"), i = road.findIndex((l) => String(l.id) === String(legId));
  return [road[i], road[i + 1]] as [Leg | undefined, Leg | undefined];
};
/** The rider accepted this short day, and it still ends in the same place. */
export function keptShort(legs: Leg[], legId: number | string): boolean {
  const [a, b] = withNext(legs, legId);
  return !!a?.short_ok && (a.short_ok === endKey(a) || (!!b && a.short_ok === oldKey(a, b)));
}
/** Less than half of what the rider can ride that day. Not on days that are short on purpose: with a visit, or the rider's own maximum. */
export const isShort = (l: Leg, lim: DayLimit) => l.mode !== "car" && l.mode !== "air" && !!l.fuel && !lim.visits && !lim.own && l.fuel.route_km < lim.km / 2;

/** With less riding than this, and the next day short enough to ride on, a night is hardly ever meant. */
const TINY_KM = 50;
/**
 * A short day (under half the limit) ending at a stop the app added, followed by a long day: suggest moving that stop.
 * `skip`: a day of a few km that fits in one ride with the next: suggest riding on instead.
 */
export function balanceFor({ trip, legs, stays }: T, legId: number | string, limitOf: LimitOf): Balance | undefined {
  const [a, b] = withNext(legs, legId), start = iso(trip.start_date);
  if (!a?.fuel || !b?.fuel || a.mode === "car" || b.mode === "car" || a.to_place.name !== b.from_place.name) return undefined;
  const stay = stays.find((s) => s.added && !s.fixed && s.check_in === a.day && s.check_out === b.day && s.place.name === a.to_place.name);
  if (!stay || limitOf(a).own || limitOf(b).own || limitOf(b).longer || limitOf(a).visits) return undefined;
  const aKm = a.fuel.route_km, bKm = b.fuel.route_km, skip = aKm < TINY_KM && aKm + bKm <= limitOf(b).km && (limitOf(a).hours?.total ?? 0) + (limitOf(b).hours?.total ?? 0) <= limitOf(b).maxHours + HOURS_SLACK && !samePlace(a.from_place, b.to_place);
  if (!skip && (aKm >= limitOf(a).km / 2 || bKm < limitOf(b).km * 0.75)) return undefined;
  return { legA: a.id, legB: b.id, labelA: tripDay(start, a.day), labelB: tripDay(start, b.day), aKm, bKm, stop: short(a.to_place.name), from: short(a.from_place.name), end: b.to_place, skip };
}

/** While a choice between two roads is open, both are on the map in the colours of their buttons (Jesse, Dec 26). */
export const roadChoice = (problem: Problem | null, f: Leg["fuel"]) => (problem === "ferry" ? { other: f?.ferry?.other, planFirst: true }
  : problem === "route" ? { other: f?.route_alt?.other, planFirst: f?.route_alt?.kind !== "shorter" } : undefined);

/** The first thing to decide on a day, or null. Choices that change the route or the limit come before the length. */
export function dayProblem(t: T, l: Leg, limitOf: LimitOf): Problem | null {
  if (l.mode === "air" || l.day < today()) return null; // a day already ridden has nothing left to decide
  if (!l.vehicle_id) return "bike";
  if (!l.fuel) return "unplanned";
  const lim = limitOf(l), f = l.fuel;
  if (f.ferry && !f.ferry.only && !f.ferry.decided) return "ferry";
  if (f.route_alt && !f.route_alt.decided) return "route";
  if (lim.ferry && !lim.ferry.time && !f.ferry?.quick) return "ferryTime";
  if (lim.hours?.side) return "side";
  // A visit that leaves little time to ride: sleep there? Not when the day still gets where it has to be.
  const tooLong = ["over", "far"].includes(limitState(l, lim.km));
  if ((tooLong || appNight(t, l)) && lateVisit(l, lim)) return "visit";
  if (tooLong) return "long";
  if (!keptShort(t.legs, l.id) && balanceFor(t, l.id, limitOf)) return "balance";
  return null;
}

/** Why the app put a night here: riding on to the next stop would be too long for one day. Null for nights the rider chose. */
export function whyNight(t: T, l: Leg, limitOf: LimitOf, u: Units): string | null {
  const next = t.legs[t.legs.indexOf(l) + 1], lim = limitOf(l, true), pace = lim.own ? "own" : lim.leisurely ? "leisurely" : null;
  if (l.day < today() || !l.fuel || !next?.fuel || !appNight(t, l)) return null;
  const km = l.fuel.route_km + next.fuel.route_km;
  const inKm = lim.hours?.byKm.km ?? lim.km, total = (lim.hours?.total ?? 0) + (limitOf(next, true).hours?.total ?? 0);
  if (km <= inKm + stretchKm(inKm, pace)) return total <= lim.maxHours + HOURS_SLACK ? null
    : `The app chose the night in ${short(l.to_place.name)}. Riding on to ${short(next.to_place.name)} would make it about ${hoursText(total)} of riding, and your maximum for this day is ${hoursText(lim.maxHours)}.`;
  return `The app chose the night in ${short(l.to_place.name)}. Riding on to ${short(next.to_place.name)} would make it ${u.d(km)}, and your maximum for this day is ${u.d(inKm)}.`;
}

/** The yellow tag on a day in the list. */
export function problemTag(p: Problem, l: Leg, lim: DayLimit, u: Units): string {
  switch (p) {
    case "bike": return l.mode === "car" ? "Choose a vehicle" : "Choose a bike";
    case "unplanned": return l.fuel_error ? "Not planned yet" : "Being planned";
    case "ferry": return "Ferry or road?";
    case "route": return "Choose a route";
    case "ferryTime": return "Check the ferry times";
    case "side": return "Long side road";
    case "visit": return `Sleep in ${short(lateVisit(l, lim)?.place.name ?? "")}?`;
    case "long": return lim.hours?.binds ? `About ${hoursText(lim.hours.total - lim.hours.max)} too long` : `${u.gap(l.fuel!.route_km, lim.km)} too long`;
    case "balance": return l.fuel!.route_km < TINY_KM ? `Only ${u.d(l.fuel!.route_km)}` : "Short, then long";
  }
}

/** The grey line under a day's destination: km, fuel stops and anything special that is already settled. */
export function dayFacts(l: Leg, lim: DayLimit, long: boolean, shortOk: boolean, u: Units, places = true): string {
  if (l.mode === "air") return "Flight";
  const f = l.fuel;
  if (!f) return "";
  const parts = [u.d(f.route_km), ...(lim.hours ? [`about ${hoursText(lim.hours.total)} of riding`] : [])];
  if (isShort(l, lim)) parts.push(shortOk ? "short day accepted" : "short day");
  if (limitState(l, lim.km) === "accepted") parts.push("long day accepted");
  if (lim.longer) parts.push("longer day");
  if (!long) parts.push(f.stops.length ? days(f.stops.length, "fuel stop") : "no fuel stop");
  if (places && l.from_place.visit) parts.push(`first visiting ${short(l.from_place.name)}`);
  if (places) for (const v of l.via) if (v.visit) parts.push(`visiting ${short(v.name)}`);
  if (lim.border) parts.push("border crossing");
  if (f.ferry?.chosen === "ferry") parts.push(lim.ferry?.time === "unknown" ? "check the ferry times" : "ferry");
  if (lim.twisty && f.route_km > lim.twisty.lowKm) parts.push("twisty road");
  return parts.join(", ");
}

/** The places on the way, on their own line under a day's start and end: "Via De Aar, visiting Bloemfontein". Empty when there are none. */
export function dayPlaces(l: Leg): string {
  const parts = l.from_place.visit ? [`first visiting ${short(l.from_place.name)}`] : [];
  const via = l.via.filter((v) => v.side !== "past");
  via.forEach((v, i) => parts.push(`${v.visit ? "visiting " : i && !via[i - 1].visit ? "" : "via "}${short(v.name)}`));
  const s = parts.join(", ");
  return s && s[0].toUpperCase() + s.slice(1);
}

/** The box at the top of a trip. `head` is its small heading (none for "the app is busy"); `line` is the short version on the trip's card. */
export type Step = { head?: string; title: string; sub: string; button?: string; href?: string; after?: string; line: string; todo: boolean; newTowns?: "all" | "back";
  /** The destination, when it could be fixed on its days together with the answer. */
  pin?: { stayId: number; place: string; days: string } };
const NEXT = "Next step";

/** "Suggest new towns?" after a bike or pace change, or null when there is nothing to ask. */
export function newTownsStep(t: T, limitOf: LimitOf, today: string, u: Units): Step | null {
  const l = t.legs.find((x) => x.mode !== "air");
  if (!l) return null;
  const { km: limit, bike, leisurely, own } = limitOf({ vehicle_id: l.vehicle_id, trip_id: t.trip.id, mode: l.mode });
  if (!askNewTowns(t, limit, today)) return null;
  const who = `${bike ? ` for the ${bike.name}` : ""}${leisurely ? " at a leisurely pace" : ""}`;
  const dated = !isUndated(iso(t.trip.start_date));
  if (bigger(t.trip, limit)) {
    const dest = destination(t), st = t.stays.find((s) => samePlace(s.place, dest) && s.check_in > today);
    const fixed = t.stays.filter((s) => s.fixed && s.check_in > today).map((s) => `${short(s.place.name)} (${stayDays(t.trip.start_date, s.check_in, s.check_out)})`);
    const stay = [...(fixed.length ? [`The fixed days in ${fixed.join(" and ")}`] : []), ...(st && !st.fixed ? [short(dest.name)] : []), fixed.length || st ? "your rest days" : "Your rest days"];
    return {
      head: NEXT, title: `New towns${who}?`, sub: `${own ? `Your own maximum is ${u.d(limit)} a day` : `You can ride up to ${u.d(limit)} a day now`}, so you may need fewer riding days.`,
      after: `${stay.length > 1 ? `${stay.slice(0, -1).join(", ")} and ${stay[stay.length - 1]}` : stay[0]} stay. Other towns you sleep in for one night can change, also the ones you picked. You can undo it.`,
      line: "Next: new towns, or keep yours?", todo: true, newTowns: "all",
      pin: dated && st && !st.fixed ? { stayId: st.id, place: short(dest.name), days: stayDays(t.trip.start_date, st.check_in, st.check_out) } : undefined,
    };
  }
  const then = dated ? "you may be home later" : "the trip may get longer";
  return {
    head: NEXT, title: `Suggest new towns${who}?`,
    sub: `${own ? `Your own maximum is ${u.d(limit)} a day` : `You can ride up to ${u.d(limit)} a day now`}. Your towns were chosen for ${u.d(t.trip.towns_km!)} a day. With new towns, ${then}.`,
    after: "Your destination, rest days and towns you chose yourself stay.",
    line: "Next: new towns, or keep yours?", todo: true, newTowns: "all",
  };
}

/** "Ride through Paternoster again?" for trips from before Dec 26, or null. */
function backStep(t: T, today: string): Step | null {
  const names = [...new Set(passedAgain(t, today).map((p) => short(p.name)))];
  if (!names.length) return null;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return {
    head: NEXT, title: `Ride through ${list} again?`,
    sub: `Your way back goes through ${list}, because you added ${names.length === 1 ? "it" : "them"} for the way there.`,
    after: `With the normal route home, the app chooses new towns for that part. ${isUndated(iso(t.trip.start_date)) ? "The trip may get shorter." : "You may be home earlier."} The rest of the trip stays.`,
    line: `Next: ${list} on the way back too?`, todo: true, newTowns: "back",
  };
}

/**
 * The one thing to do next on a trip, or null (no box). Only things a rider could easily miss or not know how to do
 * (Jesse, Dec 25): the main functions, such as the packing list, setting dates and the trip summary, are never a step.
 */
export function nextStep(t: T, limitOf: LimitOf, today: string, u: Units): Step | null {
  const { trip, legs } = t;
  const start = iso(trip.start_date), end = iso(trip.end_date), base = `/trips/${trip.id}`;
  const road = legs.filter((l) => l.mode !== "air");
  const nameOf = (l: Leg) => dayNo(start, l.day).toLowerCase();

  if (trip.suggest_stops) return { title: "Choosing your towns", sub: "The app looks for a town for each night. This can take a couple of minutes.", line: "Choosing your towns", todo: false };

  if (today > end) {
    return trip.status === "reviewed"
      ? null
      : { head: NEXT, title: "How did the trip go?", sub: "Three short questions, so your next packing list is better.", button: "Start the review", href: `${base}/review`, line: "Next: review this trip", todo: true };
  }
  if (today >= start) {
    const ride = legs.find((l) => l.day === today);
    const next = legs.find((l) => l.day > today);
    return ride
      ? { head: "Today", title: `${short(ride.from_place.name)} to ${short(ride.to_place.name)}`, sub: ride.fuel ? `${dayFacts(ride, limitOf(ride), false, keptShort(legs, ride.id), u)}.` : "", button: "Open today's ride", href: `${base}/today`, line: `Today: ride to ${short(ride.to_place.name)}`, todo: true }
      : { head: "Today", title: restTitle(t.stays.find((s) => s.check_in <= today && today < s.check_out)?.place.name), sub: next ? `Next ride: ${short(next.to_place.name)} on ${fmtDay(next.day)}.` : "", button: next ? "See the next ride" : undefined, href: next ? `${base}/day/${next.id}` : undefined, line: "Today: rest / local riding", todo: false };
  }

  const ask = newTownsStep(t, limitOf, today, u);
  if (ask) return ask;
  const again = backStep(t, today);
  if (again) return again;
  if (!legs.length) return { title: "Add your first day", sub: "This trip has no days yet.", line: "No days yet", todo: true };
  const all = road.map((l) => ({ l, p: dayProblem(t, l, limitOf) })).filter((x): x is { l: Leg; p: Problem } => !!x.p);
  // Days still being worked out are not the rider's job, unless planning them failed.
  const open = all.filter((x) => x.p !== "unplanned" || x.l.fuel_error);
  // The first kind of decision, for all the days that need it. "After this" names the next kind, never a main function.
  const decide = (list: typeof open): Step => {
    const { l, p } = list[0];
    const same = list.filter((x) => x.p === p);
    const nos = same.map((x) => dayNo(start, x.l.day).slice(4));
    const daysText = same.length === 1 ? `Day ${nos[0]}` : `Days ${nos.slice(0, -1).join(", ")} and ${nos[nos.length - 1]}`;
    const lim = limitOf(l);
    const rest = list.filter((x) => x.p !== p);
    const then = rest.length ? decide(rest).line.replace(/^Next: /, "") : "";
    const step = (title: string, sub: string, button: string, line: string, href = `${base}/day/${l.id}`): Step => ({ head: NEXT, title, sub, button, href, line: `Next: ${line}`, after: then && `After this: ${then}`, todo: true });
    const each = same.length > 1;
    switch (p) {
      case "bike": if (l.mode === "car") return step(`Choose the vehicle for ${nameOf(l)}`, "The app needs its range to plan fuel stops.", `Open ${nameOf(l)}`, "choose the vehicle");
        return step("Choose the bike", "The app needs it to plan fuel stops and your daily distance.", "Choose the bike", "choose the bike", `${base}/details?edit=bike`);
      case "unplanned":
        if (crowKm([l.from_place, ...l.via, l.to_place]) > FAR_KM) return step("Add overnight stops", `${dayNo(start, l.day)} is far too long for one day. Add stops on the way, then the app plans the days.`, "Add a stop", "add overnight stops", `${base}/add`);
        return step(each ? `Plan ${same.length} days` : `Plan ${nameOf(l)}`, `${daysText} couldn't be planned yet: the map service didn't answer.`, `Open ${nameOf(l)}`, each ? `plan ${same.length} days` : `plan ${nameOf(l)}`);
      case "ferry": return step(each ? "Choose ferry or road" : `Ferry or road on ${nameOf(l)}?`, `${daysText} can go by ferry or by road.`, `Choose for ${nameOf(l)}`, "choose ferry or road");
      case "route": return step(each ? `Choose a route for ${same.length} days` : `Choose a route for ${nameOf(l)}`, `${daysText} ${each ? "have" : "has"} a usual route and a shorter one.${gravelOf(same.map((x) => x.l.fuel!))}`, `Choose for ${nameOf(l)}`, "choose a route");
      case "ferryTime": return step("Check the ferry times", `How much of ${nameOf(l)} the ferry takes decides how far you can still ride.`, `Open ${nameOf(l)}`, "check the ferry times");
      case "side": {
        const s = lim.hours!.side!, name = short(s.place.name);
        return step(`${name} is on a long side road`, `Riding in and back the same way takes about ${hoursText(s.extra)} on ${nameOf(l)}.`, `Open ${nameOf(l)}`, `ride to ${name}, or stay on the main road?`);
      }
      case "visit": {
        const name = short(lateVisit(l, lim)?.place.name ?? "");
        return step(`Sleep in ${name}?`, `On ${nameOf(l)} you get there late, so little time is left to ride on.`, `Open ${nameOf(l)}`, `sleep in ${name}?`);
      }
      case "long": {
        // Too long in hours: the km limit isn't the reason to give.
        const byHours = same.every((x) => limitOf(x.l).hours?.binds);
        const limits = new Set(same.map((x) => limitOf(x.l).km));
        const owns = same.every((x) => limitOf(x.l).own === lim.own && limitOf(x.l).km === lim.own);
        const why = owns ? `your own maximum of ${u.d(lim.own!)}` : byHours && same.every((x) => { const m = limitOf(x.l); return !m.visits && !m.ferry; }) ? `your ${hoursText(lim.maxHours)} of riding a day` : limits.size === 1 && !same.some((x) => { const m = limitOf(x.l); return m.hours?.binds || m.visits || m.border || m.ferry || (m.twisty && !m.twisty.kept); }) ? `the ${u.d(lim.km)} ${lim.leisurely ? "of your leisurely pace" : lim.bike ? `you set for the ${lim.bike.name}` : "limit you set"}` : `${each ? "their" : "its"} limit for the day`;
        return step(`Fix ${days(same.length, "long day")}`, `${daysText} ${each ? "are" : "is"} longer than ${why}.`, `Fix ${nameOf(l)}`, `fix ${days(same.length, "long day")}`);
      }
      case "balance": if (balanceFor(t, l.id, limitOf)?.skip) return step(`Only ${u.d(l.fuel!.route_km)} on ${nameOf(l)}`, "You can ride on to the next stop the same day.", `Open ${nameOf(l)}`, `look at ${nameOf(l)}`);
        return step(`Even out ${nameOf(l)}`, "A short day is followed by a long one. Sleeping further on makes both easier.", `Open ${nameOf(l)}`, "even out two days");
    }
  };
  if (open.length) return decide(open);
  // A trip planned without a night away wasn't asked about camping; now it has one (Jesse, Dec 29). Trips from before that question have no pace.
  if (trip.camping == null && !camps(trip, t.stays) && trip.pace && !all.length && t.stays.some((s) => !s.accommodation)) return { head: NEXT, title: "Will you camp?", sub: "Your trip now has a night away. With camping, the gear goes on your packing list.", button: "Yes or no", href: `${base}/details?edit=camping`, line: "Next: will you camp?", todo: true };
  if (all.length) return { title: "Working out your route", sub: `${days(all.length)} still to plan, with fuel stops. It goes by itself and can take a minute for each day.`, line: "Route being worked out", todo: false };
  return null;
}

/**
 * The stops of the trip that a day can go on to instead, skipping the ones in between. `i` is the ride of that day. Never
 * past the destination (Jesse, Dec 26: on day 1, "Bloemfontein" was the night on the way home, 11 days later), and not
 * where the day starts. `rest`: the ride leaves on an earlier rest day, so its own end counts too.
 */
export function stopsAhead<L extends Pick<Leg, "from_place" | "to_place">>(legs: L[], i: number, circular: boolean, rest = false): L[] {
  const s = legs[0].from_place, far = (l: L) => haversineKm([s.lat, s.lon], [l.to_place.lat, l.to_place.lon]);
  const turn = legs.reduce((a, l, n) => (far(l) > far(legs[a]) ? n : a), 0);
  const seen = rest ? [legs[i].from_place] : [legs[i].from_place, legs[i].to_place];
  return legs.slice(rest ? i : i + 1, !circular && i <= turn ? turn + 1 : undefined).filter((l) => {
    if (seen.some((p) => p.name === l.to_place.name || samePlace(p, l.to_place))) return false;
    seen.push(l.to_place);
    return true;
  });
}

/** Those stops for the screens, with the road km to each: the rides up to it added up. */
export function laterEnds({ trip, legs, stays }: T, i: number, day: string, rest = false): LaterEnd[] {
  // Never past a place on fixed days. To get to one sooner, the free days can go before this ride: leave later, or rest where it starts.
  const past = (l: Leg) => stays.some((s) => s.fixed && s.check_in >= day && s.check_in < l.day);
  const wait = trip.start_date > today() && !isUndated(trip.start_date) && !fixedAround({ trip, stays }, legs[i]).before ? "leaveLater" as const
    : stays.some((s) => s.check_out === legs[i].day && s.place.name === legs[i].from_place.name) ? "rest" as const : undefined;
  const km = (l: Leg) => l.fuel?.route_km ?? 1.25 * haversineKm([l.from_place.lat, l.from_place.lon], [l.to_place.lat, l.to_place.lon]);
  return stopsAhead(legs, i, trip.direction === "circular", rest).filter((l) => !past(l)).map((l) => {
    const f = fixedAround({ trip, stays }, l, daysBetween(day, l.day));
    return {
    place: l.to_place, fixed: f.after ?? undefined, wait: f.own && !rest ? wait : undefined, label: dayNo(iso(trip.start_date), l.day), home: l === legs[legs.length - 1] && samePlace(l.to_place, legs[0].from_place), freed: daysBetween(day, l.day),
    hasStay: stays.some((s) => s.check_in === l.day && s.place.name === l.to_place.name),
    km: Math.round(legs.slice(i, legs.indexOf(l) + 1).reduce((a, x) => a + km(x), 0)),
    };
  });
}

/**
 * The stops from a ride on that can give up a night (Jesse, Dec 27), its own end included. Everything before such a stop moves a
 * day later, so none past a place on fixed days.
 */
export function spareLater(stays: Stay[], day: string): Stay[] {
  const ahead = stays.filter((s) => s.check_in >= day).sort((a, b) => a.check_in.localeCompare(b.check_in));
  const wall = ahead.findIndex((s) => s.fixed);
  return ahead.slice(0, wall < 0 ? undefined : wall).filter((s) => daysBetween(s.check_in, s.check_out) >= 2);
}
/** One of those stops, for the screens. `nights`: how many there are, `day`: the day the rider gets there, both before the change. */
export type LaterStay = { id: number; name: string; nights: number; day: string };

/** Everything the screens for one day need to know about the days around it. */
export function dayContext(t: T, legId: string | number) {
  const start = iso(t.trip.start_date);
  const legs = t.legs.filter((l) => l.mode !== "air");
  const i = legs.findIndex((l) => String(l.id) === String(legId));
  if (i < 0) return null;
  const leg = legs[i];
  const stayAt = (l: Leg) => t.stays.find((s) => s.check_in === l.day && s.place.name === l.to_place.name);
  const st = stayAt(leg);
  const later = laterEnds({ ...t, legs }, i, leg.day);
  const fixed = fixedAround(t, leg);
  // The first free day after the last place on fixed days before this ride: nights from there on can be given up without moving it.
  const free = [...t.stays].reverse().find((s) => s.fixed && s.check_in < leg.day)?.check_out ?? "";
  return {
    leg, start, later, stay: st, fixed,
    // Leaving a day earlier is possible, and moves nothing that is fixed.
    canStart: !isUndated(start) && start > today() && !fixed.before,
    laterStays: spareLater(t.stays, leg.day).map((s) => ({ id: s.id, name: short(s.place.name), nights: daysBetween(s.check_in, s.check_out), day: dayNo(start, s.check_in) })),
    firstDay: i === 0, last: i === legs.length - 1,
    earlierStays: t.stays.filter((s) => !s.fixed && s.check_in >= free && s.check_out <= leg.day && daysBetween(s.check_in, s.check_out) >= 2)
      .map((s) => ({ id: s.id, name: short(s.place.name), nights: daysBetween(s.check_in, s.check_out) })),
  };
}

/** The rest days after each ride, one list per stop, with the ride that follows them. */
export function restRuns(t: T): { after: Leg; next: Leg; days: string[] }[] {
  return t.legs.flatMap((l, i) => {
    const next = t.legs[i + 1];
    const d = restDays(l.day, next?.day);
    return d.length ? [{ after: l, next, days: d }] : [];
  });
}
