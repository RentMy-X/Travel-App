"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import Spinner, { Busy } from "./Spinner";
import { useChange } from "./Refused";
import { balanceTowns, changeDayEnd, type EvenTown, keepShortDay, moveOvernight } from "@/app/actions";
import type { Place } from "@/lib/types";
import { useUnits } from "./UnitsProvider";

/** `end`: where the second day ends. `skip`: the first day is only a few km, and both fit in one. */
export type Balance = { legA: number; legB: number; labelA: string; labelB: string; aKm: number; bKm: number; stop: string; from: string; end: Place; skip: boolean };

/** Suggest moving an added overnight stop further along, so a short day and the long day after it even out. */
export default function BalanceDays({ b }: { b: Balance }) {
  const u = useUnits();
  const [towns, setTowns] = useState<EvenTown[] | null>(null);
  const [straight, setStraight] = useState<number | null>(b.skip ? b.aKm + b.bKm : null);
  const ride = useChange();
  const [error, setError] = useState<string | null>(null);
  // Which action is running; the transition's pending flag says whether it still is.
  const [mode, setMode] = useState<"finding" | "moving" | "keeping">("finding");
  const [pending, start] = useWork();
  const step = pending ? mode : "idle";
  const half = Math.round((b.aKm + b.bKm) / 2);
  const end = b.end.name.split(",")[0], day = b.labelA.split(" · ")[0];

  const find = () => {
    setMode("finding");
    start(async () => {
      setError(null);
      try {
        const r = await balanceTowns(b.legA, b.legB);
        setTowns(r.towns.length ? r.towns : null);
        setStraight(r.straight ?? null);
        if (r.error) setError(r.error);
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });
  };

  const use = (t: EvenTown) => {
    setMode("moving");
    start(async () => {
      setError(null);
      try {
        const place: Place = { name: t.name, lat: t.lat, lon: t.lon };
        const r = await moveOvernight(b.legA, b.legB, place);
        if (r.error) setError(r.error);
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });
  };

  const keep = () => {
    setMode("keeping");
    start(async () => {
      setError(null);
      try {
        const r = await keepShortDay(b.legA, true);
        if (r.error) setError(r.error);
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });
  };

  return (
    <section className="problem">
      <div>
        <h2 className="text-[21px] leading-tight font-bold">{b.skip ? `Only ${u.d(b.aKm)} on ${day.toLowerCase()}` : "A short day, then a long one"}</h2>
        {b.skip ? <p className="mt-1 leading-snug">{b.from} to {b.stop} is a very short ride. You can ride on to {end} the same day, about {u.d(b.aKm + b.bKm)}.</p> : <p className="mt-1 leading-snug">{b.labelA.split(" · ")[0]} is {u.d(b.aKm)} and {b.labelB.split(" · ")[0].toLowerCase()} is {u.d(b.bKm)}. {straight == null && `Sleep somewhere else than ${b.stop} and each day may be about ${u.d(half)}.`}</p>}
      </div>
      {straight != null && (
        <div className="space-y-1.5">
          {!b.skip && <p className="leading-snug">The road turns back at {b.stop}. Without that night, {b.from} to {end} is {u.d(straight)}, within a day&apos;s ride.</p>}
          <button type="button" className="btn w-full" disabled={step !== "idle" || ride.pending} onClick={() => ride.run((anyway) => changeDayEnd(b.legA, b.end, "earlier", "endHere", anyway))}>{ride.pending ? <Busy>Saving…</Busy> : `Ride on to ${end}`}</button>
          <p className="muted">The night in {b.stop} is dropped, and the days after it move a day earlier.</p>
          {ride.note}
        </div>
      )}
      {!towns && straight == null && (
        <button type="button" className="btn w-full" disabled={step !== "idle"} onClick={find}>
          {step === "finding" ? <Busy>Looking for towns…</Busy> : "Suggest a town near halfway"}
        </button>
      )}
      {towns && towns.length > 0 && (
        <ul className="space-y-2">
          {towns.map((t) => (
            <li key={t.name}>
              <button type="button" className="w-full rounded-[14px] border border-line bg-white px-3.5 py-2.5 text-left active:bg-sand" disabled={step !== "idle"} onClick={() => use(t)}>
                <span className="font-semibold">Sleep in {t.name}</span>{t.fuel ? <span className="muted"> (fuel there)</span> : <span className="muted"> (no Refueling Point found)</span>}
                <span className="muted block">{b.labelA.split(" · ")[0]} {u.d(t.aKm)}, {b.labelB.split(" · ")[0].toLowerCase()} {u.d(t.bKm)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn-ghost w-full" disabled={step !== "idle"} onClick={keep}>{step === "keeping" ? <Busy>Saving…</Busy> : "Keep it a short day"}</button>
      {step === "moving" && <p className="muted flex items-center gap-2"><Spinner />Moving the stop and re-planning fuel for both days. This can take a minute…</p>}
      {error && <p className="text-alert">{error}</p>}
    </section>
  );
}
