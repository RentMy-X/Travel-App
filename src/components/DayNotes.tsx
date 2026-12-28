"use client";

import Link from "next/link";
import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { acceptOverLimit, directDay, dropMorningVisit, keepShortDay, setFerryChoice, setFerryTime, setRouteChoice, setTwisty } from "@/app/actions";
import { ferryName } from "@/lib/ferry";
import { borderDayKm, hoursText, limitState, slowBorder } from "@/lib/limits";
import type { DayLimit } from "@/lib/trips";
import type { Leg } from "@/lib/types";
import { short } from "@/lib/tripSteps";
import { viaText } from "@/lib/visits";
import Icon, { type IconName } from "./Icon";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";

/** What is already settled or good to know about this day: one short line each, with a way to change a choice. */
export default function DayNotes({ leg, limit, base, night, shortDay }: { leg: Leg; limit: DayLimit; base: string; night?: string | null; shortDay?: "open" | "accepted" }) {
  const u = useUnits();
  const [pending, start] = useWork();
  const [doing, setDoing] = useState("");
  const [error, setError] = useState<string | null>(null);
  const f = leg.fuel;
  if (!f) return null;
  const run = (what: string, fn: () => Promise<{ error?: string } | void>) => {
    setDoing(what); setError(null);
    start(async () => { try { const r = await fn(); if (r?.error) setError(r.error); } catch { setError("That didn't go through. Reload the page and try again."); } });
  };
  const change = (what: string, text: string, fn: () => Promise<{ error?: string } | void>) => (
    <button type="button" className="lnk" disabled={pending} onClick={() => run(what, fn)}>{pending && doing === what ? <Busy>Saving…</Busy> : text}</button>
  );
  const notes: { key: string; icon: IconName; warn?: boolean; text: React.ReactNode; action?: React.ReactNode }[] = [];
  const pref = f.pref;
  if (pref) notes.push({
    key: "roads", icon: "gravel",
    text: pref.guide ? `You ride mostly ${pref.want} this day. To stay on this road, send the day to Beeline. By itself, a navigation app may take another road.`
      : pref.found ? `You asked for mostly ${pref.want}. No other road here is better for that, so this is the usual one.`
      : `You asked for mostly ${pref.want}. The app could not look for such a road here, so this is the usual one.`,
    action: <Link href={`${base}/roads`} className="lnk">Tar or gravel?</Link>,
  });
  if (pref?.park_km) notes.push({ key: "park", icon: "ask", warn: true, text: `About ${u.d(pref.park_km)} goes through a national park. Many parks don't allow motorcycles, so check before you go.` });
  const mine = !!limit.own && (limit.km === limit.own || !!limit.longer); // what counts is the rider's own maximum, not what comes off for a border or a ferry
  if (leg.own_km) notes.push({ key: "own", icon: "check", text: `Your maximum for this day is ${u.d(leg.own_km)}.`, action: <Link href={`${base}/change?do=max`} className="lnk">Change</Link> });
  const scenic = leg.via.filter((v) => v.scenic).map((v) => short(v.name));
  if (scenic.length) notes.push({ key: "scenic", icon: "scenic", text: `You ride through ${scenic.length > 1 ? `${scenic.slice(0, -1).join(", ")} and ` : ""}${scenic[scenic.length - 1]}, on scenic roads${f.calm && !pref?.guide ? " and off motorways" : ""}. To keep to this road, send the day to Beeline. By itself, a navigation app may take another road.`,
    action: change("scenic", "Take the direct road this day", () => directDay(leg.id)) });
  else if (f.calm && !pref?.guide) notes.push({ key: "calm", icon: "route", text: "You stay off motorways this day. To keep to this road, send the day to Beeline. By itself, a navigation app may take the motorway." });
  const fe = f.ferry, time = limit.ferry?.time, alt = f.route_alt, tw = limit.twisty;

  if (limitState(leg, limit.km) === "accepted") notes.push({ key: "ok", icon: "check", text: limit.hours?.binds ? `You accepted this long day: about ${hoursText(limit.hours.total)} of riding, where your limit is ${hoursText(limit.hours.max)}.` : `You accepted this long day: ${u.d(f.route_km)}, ${u.gap(f.route_km, limit.km)} over your ${u.d(limit.km)} limit.`, action: change("ok", "Undo", () => acceptOverLimit(leg.id, false)) });
  if (shortDay === "open") notes.push({ key: "short", icon: "route", text: `This is a short day: ${u.d(f.route_km)}, less than half of what you can ride this day.`, action: change("short", "Accept this short day", () => keepShortDay(leg.id, true)) });
  if (shortDay === "accepted") notes.push({ key: "short", icon: "check", text: `You accepted this short day: ${u.d(f.route_km)}.`, action: change("short", "Undo", () => keepShortDay(leg.id, false)) });
  if (night) notes.push({ key: "night", icon: "bed", text: night });
  if (limit.longer?.auto) notes.push({ key: "ok", icon: "check", text: `A slightly longer day: ${u.d(f.route_km)}, where your leisurely pace is up to ${u.d(limit.longer.leisurelyKm)}.`, action: <Link href={`${base}/sleep`} className="lnk">Add a night on the way</Link> });
  else if (limit.longer && limit.own) notes.push({ key: "ok", icon: "check", text: `You ride on to ${short(leg.to_place.name)} this day: ${u.d(f.route_km)}, and your maximum for this day is ${u.d(limit.own)}.`, action: change("ok", "Undo", () => acceptOverLimit(leg.id, false)) });
  else if (limit.longer) notes.push({ key: "ok", icon: "check", text: `You chose a longer day: ${u.d(f.route_km)}, where your leisurely pace is up to ${u.d(limit.longer.leisurelyKm)}. Your other days stay leisurely.`, action: change("ok", "Undo", () => acceptOverLimit(leg.id, false)) });
  if (limit.border) notes.push({ key: "border", icon: "border", text: mine ? `Border crossing (${limit.border.join(", ")}). Allow for time at the border.` : `Border crossing (${limit.border.join(", ")}). ${limit.fullKm ? `The limit drops from ${u.span(limit.fullKm, borderDayKm(limit.fullKm, limit.border))}` : `The limit is ${u.d(limit.km)}`}, ${slowBorder(limit.border) ? "so that a long wait doesn't have you riding after dark" : "for time at the border"}.` });
  // Always the same two choices, the ferry first (Jesse, Dec 27), with the one the day has now marked.
  const ferryOrRoad = fe && !fe.only && (
    <fieldset className="my-2.5 w-full space-y-2" disabled={pending}>
      <legend className="sr-only">Ferry or road?</legend>
      {([["ferry", `Take the ferry (${u.d(fe.ride_km)} riding)`], ["road", `Take the road (${u.d(fe.road_km!)})`]] as const).map(([k, text]) => {
        const on = (pending && (doing === "ferry" || doing === "road") ? doing : fe.chosen) === k;
        return (
          <label key={k} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-[14px] border-2 bg-white px-3 py-2 ${on ? "border-sea" : "border-line"}`}>
            <input type="radio" name="ferry-or-road" className="size-[22px] shrink-0 accent-sea" checked={on} onChange={() => run(k, () => setFerryChoice(leg.id, k))} />
            <span className="font-semibold">{pending && doing === k ? <Busy>Saving…</Busy> : text}</span>
          </label>
        );
      })}
    </fieldset>
  );
  if (fe && (fe.only || fe.decided)) {
    if (fe.chosen === "ferry" && time) notes.push({
      key: "ferry", icon: "ferry", warn: time === "unknown",
      text: time === "unknown" ? mine ? "Check the ferry times." : `Check the ferry times. The limit stays at ${u.d(limit.ferry!.beforeKm)} until you know how long it takes.`
        : time === "most" ? "The ferry takes most of the day, so sleep at the harbour before or after the crossing."
        : mine ? `The ferry takes ${time === "2h" ? "about 2 hours" : "half the day"}.` : `The ferry takes ${time === "2h" ? "about 2 hours" : "half the day"}, so the limit drops from ${u.span(limit.ferry!.beforeKm, Math.round(limit.ferry!.beforeKm * (time === "2h" ? 0.75 : 0.5)))}.`,
      action: <>{time === "most" && <Link href={`${base}/sleep`} className="lnk">Add a night at the harbour</Link>}{ferryOrRoad}{change("time", "Change the time", () => setFerryTime(leg.id, null))}</>,
    });
    if (fe.chosen === "ferry" && !time && fe.quick) notes.push({
      key: "ferry", icon: "ferry",
      text: `${ferryName(fe.text) ? `Ferry: ${ferryName(fe.text).replace(/ Ferry$/i, "")}` : "This day has a ferry"}, ${u.d(fe.sea_km)} at sea, plus waiting. Check the ferry times.`,
      action: ferryOrRoad,
    });
    if (fe.chosen === "road") notes.push({ key: "road", icon: "ferry", text: "You ride around by road instead of taking the ferry.", action: ferryOrRoad });
  }
  if (limit.visits) {
    const list = [leg.from_place, ...leg.via].filter((p) => p.visit).map(viaText).join(" and ");
    notes.push({ key: "visit", icon: "map", text: `Visiting ${list}, so the limit drops from ${u.span(limit.visits.beforeKm, limit.visits.afterKm)}.`,
      action: leg.via.some((p) => p.visit) ? <Link href={`${base}/change?do=via`} className="lnk">Change</Link> : leg.from_place.visit && change("visit", "No visit in the morning", () => dropMorningVisit(leg.id)) });
  }
  const via = (t?: string[]) => (t?.length ? ` via ${t.join(" and ")}` : "");
  if (alt?.decided && alt.kind === "shorter") notes.push({
    key: "alt", icon: "route", text: alt.chosen === "short" ? `You take the shorter road${via(alt.short_via)}, ${u.d(alt.short_km)}. It may include ${alt.short_border ? "gravel or dirt road riding, or a smaller border post" : "gravel or dirt road riding"}, so check it before you go.` : `You take the road${via(alt.long_via)}, ${u.d(alt.long_km)}.`,
    action: alt.chosen === "short" ? change("alt", `Take the road${via(alt.long_via)} instead (${u.d(alt.long_km)})`, () => setRouteChoice(leg.id, "long")) : change("alt", `Take the road${via(alt.short_via)} instead (${u.d(alt.short_km)})`, () => setRouteChoice(leg.id, "short")),
  });
  else if (alt?.decided) notes.push({
    key: "alt", icon: "route", text: alt.chosen === "short" ? `You take the shorter route of ${u.d(alt.short_km)}. It may include gravel or dirt road riding, or a smaller border post, so check it before you go.` : `You take the usual route of ${u.d(alt.long_km)}.`,
    action: alt.chosen === "short" ? change("alt", `Take the usual route instead (${u.d(alt.long_km)})`, () => setRouteChoice(leg.id, "long")) : change("alt", `Take the shorter route instead (${u.d(alt.short_km)})`, () => setRouteChoice(leg.id, "short")),
  });
  if (!alt && f.route_note) notes.push({ key: "rn", icon: "route", text: u.say(f.route_note) });
  // Only where it matters: not on a day that is short enough anyway, and a day that is too long says it in its yellow box.
  if (tw && f.route_km > tw.lowKm && (tw.kept || !["over", "far"].includes(limitState(leg, limit.km)))) notes.push({ key: "tw", icon: "bend",
    text: tw.kept ? `Twisty road, but you kept the ${u.d(tw.beforeKm)} limit.` : `About ${Math.round(tw.share * 100)}% of this road is twisty, so the limit drops from ${u.span(tw.beforeKm, tw.lowKm)}.`,
    action: change("tw", tw.kept ? `Lower it to ${u.d(tw.lowKm)}` : `Undo, keep ${u.d(tw.beforeKm)}`, () => setTwisty(leg.id, tw.kept ? null : "keep")) });
  if (f.dest_fuel === null) notes.push({ key: "df", icon: "fuel", text: `Fuel at ${short(leg.to_place.name)} couldn't be checked: the map service didn't answer.`, action: <Link href={`${base}/change`} className="lnk">Look again</Link> });
  if (f.dest_note) notes.push({ key: "dn", icon: "fuel", warn: true, text: u.say(f.dest_note) });
  f.warnings.forEach((w, i) => notes.push({ key: `w${i}`, icon: "fuel", warn: true, text: u.say(w) }));
  if (!notes.length) return null;

  return (
    <ul className="space-y-2">
      {notes.map((n) => (
        <li key={n.key} className={`flex gap-3 rounded-[14px] px-3.5 py-3 leading-snug ${n.warn ? "bg-sun-light" : "bg-[#f4f4f3]"}`}>
          <Icon name={n.icon} />
          <div className="min-w-0 flex-1">{n.text}{n.action && <div className="-mb-2 flex flex-wrap gap-x-5">{n.action}</div>}</div>
        </li>
      ))}
      {error && <li className="font-semibold text-alert">{error}</li>}
    </ul>
  );
}
