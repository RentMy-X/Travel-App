"use client";

import { nudge } from "./Nudge";
import Link from "next/link";
import { useRouter } from "@/lib/useGo";
import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { passSideRoad, rideOnAfterVisit, rideSideRoad, setFerryChoice, setFerryTime, setRouteChoice, sleepAtVisit } from "@/app/actions";
import { planLeg, useLegBusy } from "@/lib/planClient";
import { ferryName } from "@/lib/ferry";
import type { DayLimit } from "@/lib/trips";
import type { Leg } from "@/lib/types";
import type { Problem } from "@/lib/tripSteps";
import BalanceDays, { type Balance } from "./BalanceDays";
import LongDay, { sleepHref } from "./LongDay";
import { lateVisit, VISIT_TEXT } from "@/lib/visits";
import { Busy } from "./Spinner";
import { hoursText, limitState } from "@/lib/limits";
import { useUnits } from "./UnitsProvider";

export const FERRY_TIMES = [["2h", "About 2 hours"], ["half", "Half the day"], ["most", "Most of the day or overnight"], ["unknown", "Don't know yet"]] as const;

/** The one thing to decide on this day, as a yellow box with one main button. */
export default function DayProblem({ problem, leg, limit, base, balance, canMove = false }: { problem: Problem; leg: Leg; limit: DayLimit; base: string; balance?: Balance; canMove?: boolean }) {
  const u = useUnits();
  const router = useRouter();
  const [pending, start] = useWork();
  const [doing, setDoing] = useState("");
  const [error, setError] = useState<string | null>(null);
  const planning = useLegBusy(leg.id);
  const f = leg.fuel;
  const run = (what: string, fn: () => Promise<{ error?: string } | void>) => {
    setDoing(what); setError(null);
    start(async () => {
      try { const r = await fn(); if (r?.error) setError(r.error); } catch { setError("That didn't go through. Reload the page and try again."); }
    });
  };
  const label = (what: string, text: string, busy = "Planning again…") => (pending && doing === what ? <Busy>{busy}</Busy> : text);
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="text-[21px] leading-tight font-bold">{children}</h2>;
  const err = error && <p className="font-semibold text-alert">{error}</p>;

  if (problem === "long" && f) return <LongDay own={limit.own === limit.km} to={leg.to_place.name.split(",")[0]} legId={leg.id} base={base} routeKm={f.route_km} dayKm={limit.km} hours={limit.hours} stops={f.stops} canAccept={limitState(leg, limit.km) === "over"} leisurely={!!limit.leisurely} longKm={limit.longKm && f.route_km <= limit.longKm ? limit.longKm : null} bike={limit.bike?.name ?? null} twisty={limit.twisty && !limit.twisty.kept ? limit.twisty : null} />;
  const late = problem === "visit" ? lateVisit(leg, limit) : null;
  if (late && f) {
    const name = late.place.name.split(",")[0], to = leg.to_place.name.split(",")[0];
    const yes = `Yes, sleep in ${name}`;
    return (
      <section className="problem">
        <div>
          <H>Sleep in {name}?</H>
          <p className="mt-1 leading-snug">{late.morning
            ? `It is ${u.d(late.km)} to ${name}, so you only get there at the end of the day. Sleep there, and visit it the next morning. That day then gets less riding.`
            : `After ${u.d(late.km)} and ${VISIT_TEXT[late.place.visit!]} in ${name}, there is little time left to ride on. ${to} is still ${u.gap(f.route_km, late.km)} further.`}</p>
        </div>
        {canMove
          ? <button type="button" className="btn w-full" disabled={pending} onClick={() => run("sleep", () => sleepAtVisit(leg.id))}>{label("sleep", yes, "Saving…")}</button>
          : <Link href={sleepHref(base, { ...late.place, km: late.km })} className="btn w-full">{yes}</Link>}
        <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => run("go", () => rideOnAfterVisit(leg.id))}>{label("go", `No, ride on to ${to}`, "Saving…")}</button>
        {err}
      </section>
    );
  }
  const side = problem === "side" ? limit.hours?.side : null;
  if (side) {
    const name = side.place.name.split(",")[0];
    return (
      <section className="problem">
        <div>
          <H>{name} is on a long side road</H>
          <p className="mt-1 leading-snug">It is about {u.d(side.km)} in, and the same way back. That takes about {hoursText(side.extra)}. Without it, this day is about {u.d(side.route_km)} and {hoursText(side.total)} of riding.</p>
        </div>
        <button type="button" className="btn w-full" disabled={pending} onClick={() => run("past", () => passSideRoad(leg.id, side.place))}>{label("past", "Stay on the main road")}</button>
        <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => run("in", () => rideSideRoad(leg.id, side.place))}>{label("in", `Ride to ${name} anyway`, "Saving…")}</button>
        <Link href={`${base}/change?do=via`} className="lnk">Pick the right spot on the map</Link>
        {err}
      </section>
    );
  }
  if (problem === "balance" && balance) return <BalanceDays b={balance} />;

  if (problem === "bike" && leg.mode === "car") return (
    <section className="problem">
      <div><H>No vehicle chosen yet</H><p className="mt-1">The app needs its range to plan your fuel stops.</p></div>
      <Link href={`${base}/change`} className="btn w-full">Choose the vehicle</Link>
    </section>
  );
  if (problem === "bike") return (
    <section className="problem">
      <div><H>No bike chosen yet</H><p className="mt-1">The app needs the bike&apos;s range to plan your fuel stops.</p></div>
      <Link href={`/trips/${leg.trip_id}/details?edit=bike`} className="btn w-full">Choose the bike</Link>
    </section>
  );

  if (problem === "unplanned") return (
    <section className="problem">
      <div>
        <H>{planning ? "Planning this day" : "This day is not planned yet"}</H>
        <p className="mt-1 leading-snug">{planning ? "The app looks up the route and the fuel stops. This can take a minute."
          : leg.fuel_error ? `Planning failed: ${u.say(leg.fuel_error.replace(/^Could not plan fuel stops: /, ""))}` : "The app plans it by itself in a moment."}</p>
      </div>
      <button type="button" className="btn w-full" disabled={planning}
        onClick={async () => { setError(null); const r = await planLeg(leg.id); if (r.error) setError(`${u.say(r.error)} Try again in a minute.`); router.refresh(); nudge(); }}>
        {planning ? <Busy>Planning…</Busy> : "Plan this day"}
      </button>
      {err}
    </section>
  );

  if (problem === "ferry" && f?.ferry) {
    const fe = f.ferry;
    const sail = fe.sail_min >= 60 ? `${Math.floor(fe.sail_min / 60)} h${fe.sail_min % 60 ? ` ${fe.sail_min % 60} min` : ""}` : `${fe.sail_min} min`;
    return (
      <section className="problem">
        <div>
          <H>Ferry or road?</H>
          <p className="mt-1 leading-snug">{ferryName(fe.text) ? `${ferryName(fe.text)}: ` : "The ferry is "}about {u.d(fe.sea_km)} at sea, {sail} sailing plus waiting. With the ferry you ride {u.d(fe.ride_km)}. The road route without it is {u.d(fe.road_km!)}.</p>
        </div>
        <button type="button" className="btn w-full" disabled={pending} onClick={() => run("road", () => setFerryChoice(leg.id, "road"))}>{label("road", `Keep the road (${u.d(fe.road_km!)})`)}</button>
        <button type="button" className="btn w-full !bg-ink" disabled={pending} onClick={() => run("ferry", () => setFerryChoice(leg.id, "ferry"))}>{label("ferry", `Take the ferry (${u.d(fe.ride_km)} riding)`)}</button>
        {err}
      </section>
    );
  }

  if (problem === "route" && f?.route_alt) {
    const a = f.route_alt;
    // A clearly shorter road (Jesse, Dec 25): just the two roads, by their towns and km.
    if (a.kind === "shorter") {
      const via = (t?: string[], d = "") => (t?.length ? `Via ${t.join(" and ")}` : d);
      return (
        <section className="problem">
          <div><H>Two roads for this day</H><p className="mt-1 leading-snug">One is {u.gap(a.long_km, a.short_km)} shorter. The shorter road may include {a.short_border ? "gravel or dirt road riding, or a smaller border post" : "gravel or dirt road riding"}.</p></div>
          <button type="button" className="btn w-full" disabled={pending} onClick={() => run("short", () => setRouteChoice(leg.id, "short"))}>{label("short", `${via(a.short_via, "The shorter road")}, ${u.d(a.short_km)}`)}</button>
          <button type="button" className="btn w-full !bg-ink" disabled={pending} onClick={() => run("long", () => setRouteChoice(leg.id, "long"))}>{label("long", `${via(a.long_via, "The usual road")}, ${u.d(a.long_km)}`)}</button>
          {err}
        </section>
      );
    }
    return (
      <section className="problem">
        <div><H>Two ways to ride this day</H><p className="mt-1 leading-snug">The usual route is {u.d(a.long_km)}. A shorter one of {u.d(a.short_km)} may include gravel or dirt road riding, or a smaller border post.</p></div>
        <button type="button" className="btn w-full" disabled={pending} onClick={() => run("long", () => setRouteChoice(leg.id, "long"))}>{label("long", `Keep the usual route (${u.d(a.long_km)})`)}</button>
        <button type="button" className="btn w-full !bg-ink" disabled={pending} onClick={() => run("short", () => setRouteChoice(leg.id, "short"))}>{label("short", `Take the shorter route (${u.d(a.short_km)})`)}</button>
        {err}
      </section>
    );
  }

  if (problem === "ferryTime") return (
    <section className="problem">
      <div>
        <H>How much of the day does the ferry take?</H>
        <p className="mt-1 leading-snug">
          {f?.ferry?.only && `${f.ferry.unsure ? "This road has a ferry" : "There is no road route without a ferry"}${ferryName(f.ferry.text) ? ` (${ferryName(f.ferry.text)})` : ""}. You ride ${u.d(f.ferry.ride_km)}. `}
          Count the waiting too. The app can&apos;t look up ferry times, so check them first.{limit.own === limit.km ? "" : ` Your limit is ${u.d(limit.ferry!.beforeKm)} before the ferry is taken off.`}
        </p>
      </div>
      <div className="grid gap-2">
        {FERRY_TIMES.map(([k, text]) => (
          <button key={k} type="button" className="btn-ghost w-full" disabled={pending} onClick={() => run(k, () => setFerryTime(leg.id, k))}>{label(k, text, "Saving…")}</button>
        ))}
      </div>
      {f?.ferry && !f.ferry.only && <button type="button" className="lnk" disabled={pending} onClick={() => run("road", () => setFerryChoice(leg.id, "road"))}>{label("road", `Take the road instead (${u.d(f.ferry.road_km!)})`)}</button>}
      {err}
    </section>
  );

  return null;
}
