import { limitState } from "./limits";
import { lateVisit } from "./visits";
import { appNight, askNewTowns } from "./newTowns";
import { daysBetween, fmtDay, iso, isUndated, restDays, tripDay } from "./dates";
import type { DayLimit, dayLimits } from "./trips";
import type { Leg, Stay, Trip } from "./types";
import type { Balance } from "@/components/BalanceDays";
import type { LaterEnd } from "@/components/ChangeEnd";

/** What the rider still has to decide on a riding day, worked out in one place so every screen says the same. */
export type Problem = "bike" | "unplanned" | "ferry" | "route" | "ferryTime" | "twisty" | "visit" | "long" | "balance";
type LimitOf = Awaited<ReturnType<typeof dayLimits>>;
type T = { trip: Trip; legs: Leg[]; stays: Stay[] };

export const short = (n: string) => n.split(",")[0];
/** The place part of a fuel stop's name, as a title: "Shell · near Laingsburg" is "Near Laingsburg". */
export const stopName = (name: string) => { const n = name.split(" · ").pop()!; return n[0].toUpperCase() + n.slice(1); };
export const dayNo = (start: string, d: string) => `Day ${daysBetween(start, d) + 1}`;
export const days = (n: number, word = "day") => `${n} ${word}${n === 1 ? "" : "s"}`;
const km = (n: number) => Math.round(n).toLocaleString("en-US");

/** A short day (under half the limit) ending at a stop the app added, followed by a long day: suggest moving that stop. */
export function balanceFor({ trip, legs, stays }: T, legId: number | string, limitOf: LimitOf): Balance | undefined {
  const road = legs.filter((l) => l.mode !== "air");
  const i = road.findIndex((l) => String(l.id) === String(legId));
  const a = road[i], b = road[i + 1], start = iso(trip.start_date);
  if (!a?.fuel || !b?.fuel || a.mode === "car" || b.mode === "car" || a.to_place.name !== b.from_place.name) return undefined;
  const stay = stays.find((s) => s.added && s.check_in === a.day && s.check_out === b.day && s.place.name === a.to_place.name);
  if (!stay || limitOf(a).visits || a.fuel.route_km >= limitOf(a).km / 2 || b.fuel.route_km < limitOf(b).km * 0.75) return undefined;
  return { legA: a.id, legB: b.id, labelA: tripDay(start, a.day), labelB: tripDay(start, b.day), aKm: a.fuel.route_km, bKm: b.fuel.route_km, stop: short(a.to_place.name) };
}

/** The first thing to decide on a day, or null. Choices that change the route or the limit come before the length. */
export function dayProblem(t: T, l: Leg, limitOf: LimitOf): Problem | null {
  if (l.mode === "air") return null;
  if (!l.vehicle_id) return "bike";
  if (!l.fuel) return "unplanned";
  const lim = limitOf(l), f = l.fuel;
  if (f.ferry && !f.ferry.only && !f.ferry.decided) return "ferry";
  if (f.route_alt && !f.route_alt.decided) return "route";
  if (lim.ferry && !lim.ferry.time) return "ferryTime";
  if (lim.twisty && !lim.twisty.choice) return "twisty";
  // A visit that leaves little time to ride: sleep there? Not when the day still gets where it has to be.
  const tooLong = ["over", "far"].includes(limitState(l, lim.km));
  if ((tooLong || appNight(t, l)) && lateVisit(l, lim)) return "visit";
  if (tooLong) return "long";
  if (balanceFor(t, l.id, limitOf)) return "balance";
  return null;
}

/** The yellow tag on a day in the list. */
export function problemTag(p: Problem, l: Leg, lim: DayLimit): string {
  switch (p) {
    case "bike": return l.mode === "car" ? "Choose a vehicle" : "Choose a bike";
    case "unplanned": return l.fuel_error ? "Not planned yet" : "Being planned";
    case "ferry": return "Ferry or road?";
    case "route": return "Choose a route";
    case "ferryTime": return "Check the ferry times";
    case "twisty": return "Twisty: go slower?";
    case "visit": return `Sleep in ${short(lateVisit(l, lim)?.place.name ?? "")}?`;
    case "long": return `${l.fuel!.route_km - lim.km} km too long`;
    case "balance": return "Short, then long";
  }
}

/** The grey line under a day's destination: km, fuel stops and anything special that is already settled. */
export function dayFacts(l: Leg, lim: DayLimit, long: boolean): string {
  if (l.mode === "air") return "Flight";
  const f = l.fuel;
  if (!f) return "";
  const parts = [`${f.route_km} km`];
  if (l.mode !== "car" && !lim.visits && f.route_km < lim.km / 2) parts.push("short day");
  if (limitState(l, lim.km) === "accepted") parts.push("long day accepted");
  if (!long) parts.push(f.stops.length ? days(f.stops.length, "fuel stop") : "no fuel stop");
  if (l.from_place.visit) parts.push(`first visiting ${short(l.from_place.name)}`);
  for (const v of l.via) if (v.visit) parts.push(`visiting ${short(v.name)}`);
  if (lim.border) parts.push("border crossing");
  if (f.ferry?.chosen === "ferry") parts.push(lim.ferry?.time === "unknown" ? "check the ferry times" : "ferry");
  if (lim.twisty?.choice) parts.push(lim.twisty.choice === "accept" ? `twisty, limit ${lim.twisty.suggestKm} km` : `twisty, limit kept at ${lim.twisty.beforeKm} km`);
  return parts.join(", ");
}

export type Step = { title: string; sub: string; button?: string; href?: string; external?: boolean; after?: string; line: string; todo: boolean; newTowns?: boolean };

/** "Suggest new towns?" after a bike or pace change, or null when there is nothing to ask. */
export function newTownsStep(t: T, limitOf: LimitOf, today: string): Step | null {
  const l = t.legs.find((x) => x.mode !== "air");
  if (!l) return null;
  const { km: limit, bike, leisurely } = limitOf({ vehicle_id: l.vehicle_id, trip_id: t.trip.id, mode: l.mode });
  if (!askNewTowns(t, limit, today)) return null;
  const who = `${bike ? ` for the ${bike.name}` : ""}${leisurely ? " at a leisurely pace" : ""}`;
  const more = limit > t.trip.towns_km!;
  const then = isUndated(iso(t.trip.start_date)) ? `the trip may get ${more ? "shorter" : "longer"}` : `you may be home ${more ? "earlier" : "later"}`;
  return {
    title: `Suggest new towns${who}?`,
    sub: `You can ride up to ${limit} km a day now. Your towns were chosen for ${t.trip.towns_km} km a day. With new towns, ${then}.`,
    after: "Your destination, rest days and towns you chose yourself stay.",
    line: "Next: new towns, or keep yours?", todo: true, newTowns: true,
  };
}

/** The one thing to do next on a trip. `line` is the short version on the trip's card. */
export function nextStep(t: T, limitOf: LimitOf, pack: { packed: number; total: number }, today: string): Step {
  const { trip, legs } = t;
  const start = iso(trip.start_date), end = iso(trip.end_date), base = `/trips/${trip.id}`;
  const road = legs.filter((l) => l.mode !== "air");
  const nameOf = (l: Leg) => dayNo(start, l.day).toLowerCase();

  if (trip.suggest_stops) return { title: "Choosing your towns", sub: "The app looks for a town for each night. This can take a minute.", after: "After this: your days and fuel stops", line: "Choosing your towns", todo: false };

  if (today > end) {
    return trip.status === "reviewed"
      ? { title: "Trip done and reviewed", sub: "What you noted is used for your next packing list.", button: "Look at the review", href: `${base}/review`, line: "Reviewed", todo: false }
      : { title: "How did the trip go?", sub: "Three short questions, so your next packing list is better.", button: "Start the review", href: `${base}/review`, line: "Next: review this trip", todo: true };
  }
  if (today >= start) {
    const ride = legs.find((l) => l.day === today);
    const next = legs.find((l) => l.day > today);
    return ride
      ? { title: `Today: ${short(ride.from_place.name)} to ${short(ride.to_place.name)}`, sub: ride.fuel ? `${dayFacts(ride, limitOf(ride), false)}.` : "", button: "Open today's ride", href: `${base}/today`, line: `Today: ride to ${short(ride.to_place.name)}`, todo: true }
      : { title: "Today is a rest day", sub: next ? `Next ride: ${short(next.to_place.name)} on ${fmtDay(next.day)}.` : "", button: next ? "See the next ride" : undefined, href: next ? `${base}/day/${next.id}` : undefined, line: "Today: rest day", todo: false };
  }

  const ask = newTownsStep(t, limitOf, today);
  if (ask) return ask;
  if (!legs.length) return { title: "Add your first day", sub: "This trip has no days yet.", line: "No days yet", todo: true };
  const all = road.map((l) => ({ l, p: dayProblem(t, l, limitOf) })).filter((x): x is { l: Leg; p: Problem } => !!x.p);
  // Days still being worked out are not the rider's job, unless planning them failed.
  const open = all.filter((x) => x.p !== "unplanned" || x.l.fuel_error);
  const packAfter = "After this: check your packing list";
  if (open.length) {
    const { l, p } = open[0];
    const same = open.filter((x) => x.p === p);
    const list = same.map((x) => dayNo(start, x.l.day).slice(4));
    const daysText = same.length === 1 ? `Day ${list[0]}` : `Days ${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
    const lim = limitOf(l);
    const others = open.length - same.length;
    const more = others ? ` ${days(others, "other day")} ${others === 1 ? "needs" : "need"} a decision too.` : "";
    const step = (title: string, sub: string, button: string, line: string, href = `${base}/day/${l.id}`): Step => ({ title, sub: sub + more, button, href, line: `Next: ${line}`, after: packAfter, todo: true });
    const each = same.length > 1;
    switch (p) {
      case "bike": if (l.mode === "car") return step(`Choose the vehicle for ${nameOf(l)}`, "The app needs its range to plan fuel stops.", `Open ${nameOf(l)}`, "choose the vehicle");
        return step("Choose the bike", "The app needs it to plan fuel stops and your daily distance.", "Choose the bike", "choose the bike", `${base}/details?edit=bike`);
      case "unplanned": return step(each ? `Plan ${same.length} days` : `Plan ${nameOf(l)}`, `${daysText} couldn't be planned yet: the map service didn't answer.`, `Open ${nameOf(l)}`, each ? `plan ${same.length} days` : `plan ${nameOf(l)}`);
      case "ferry": return step(each ? "Choose ferry or road" : `Ferry or road on ${nameOf(l)}?`, `${daysText} can go by ferry or by road.`, `Choose for ${nameOf(l)}`, "choose ferry or road");
      case "route": return step(each ? `Choose a route for ${same.length} days` : `Choose a route for ${nameOf(l)}`, `${daysText} ${each ? "have" : "has"} a usual route and a shorter, rougher one.`, `Choose for ${nameOf(l)}`, "choose a route");
      case "ferryTime": return step("Check the ferry times", `How much of ${nameOf(l)} the ferry takes decides how far you can still ride.`, `Open ${nameOf(l)}`, "check the ferry times");
      case "twisty": return step(each ? `${same.length} days with twisty roads` : `Twisty roads on ${nameOf(l)}`, `${daysText} will be slower. Choose whether to ride fewer kilometres.`, `Open ${nameOf(l)}`, "decide on twisty roads");
      case "visit": {
        const name = short(lateVisit(l, lim)?.place.name ?? "");
        return step(`Sleep in ${name}?`, `On ${nameOf(l)} you get there late, so little time is left to ride on.`, `Open ${nameOf(l)}`, `sleep in ${name}?`);
      }
      case "long": {
        const limits = new Set(same.map((x) => limitOf(x.l).km));
        const why = limits.size === 1 && !lim.visits ? `the ${lim.km} km ${lim.leisurely ? "of your leisurely pace" : lim.bike ? `you set for the ${lim.bike.name}` : "limit you set"}` : `${each ? "their" : "its"} limit for the day`;
        return step(`Fix ${days(same.length, "long day")}`, `${daysText} ${each ? "are" : "is"} longer than ${why}.`, `Fix ${nameOf(l)}`, `fix ${days(same.length, "long day")}`);
      }
      case "balance": return step(`Even out ${nameOf(l)}`, "A short day is followed by a long one. Sleeping further on makes both easier.", `Open ${nameOf(l)}`, "even out two days");
    }
  }
  if (all.length) return { title: "Working out your route", sub: `${days(all.length)} still to plan, with fuel stops. It goes by itself and can take a minute for each day.`, after: packAfter, line: "Route being worked out", todo: false };

  const total = road.reduce((a, l) => a + (l.fuel?.route_km ?? 0), 0);
  const riding = new Set(road.map((l) => l.day)).size;
  if (pack.packed < pack.total || pack.total === 0) {
    return { title: "Check your packing list", sub: `Your route is planned: ${km(total)} km over ${days(riding, "riding day")}.${pack.packed ? ` ${pack.packed} of ${pack.total} items are packed.` : ""}`,
      button: "Open packing list", href: `${base}/pack`, after: isUndated(start) ? "After this: set your dates, for weather and clothing" : "After this: ready to go", line: "Next: check your packing list", todo: true };
  }
  if (isUndated(start)) return { title: "Set your dates", sub: "Your route and packing are ready. Weather and your clothing plan appear once you set dates.", button: "Set your dates", href: `${base}/details?edit=dates`, after: "After this: check your clothing", line: "Next: set your dates", todo: true };
  const until = daysBetween(today, start);
  return { title: "You are ready to go", sub: `Everything is planned and packed. You leave ${until === 1 ? "tomorrow" : `in ${until} days`}.`, button: "Download trip summary", href: `${base}/pdf`, external: true, line: `Ready, leaving ${until === 1 ? "tomorrow" : `in ${until} days`}`, todo: false };
}

/** Everything the screens for one day need to know about the days around it. */
export function dayContext(t: T, legId: string | number) {
  const start = iso(t.trip.start_date);
  const legs = t.legs.filter((l) => l.mode !== "air");
  const i = legs.findIndex((l) => String(l.id) === String(legId));
  if (i < 0) return null;
  const leg = legs[i];
  const stayAt = (l: Leg) => t.stays.find((s) => s.check_in === l.day && s.place.name === l.to_place.name);
  const st = stayAt(leg);
  const later: LaterEnd[] = legs.slice(i + 1).map((l) => ({ place: l.to_place, label: dayNo(start, l.day), freed: daysBetween(leg.day, l.day), hasStay: !!stayAt(l) }));
  return {
    leg, start, later, stay: st,
    spareNights: st ? daysBetween(st.check_in, st.check_out) : 0,
    firstDay: i === 0, last: i === legs.length - 1,
    earlierStays: t.stays.filter((s) => s.check_out <= leg.day && daysBetween(s.check_in, s.check_out) >= 2)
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
