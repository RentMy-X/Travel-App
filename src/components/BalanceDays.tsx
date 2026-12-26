"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import Spinner, { Busy } from "./Spinner";
import { balanceTowns, keepShortDay, moveOvernight } from "@/app/actions";
import type { TownOption } from "@/lib/fuel";
import type { Place } from "@/lib/types";

export type Balance = { legA: number; legB: number; labelA: string; labelB: string; aKm: number; bKm: number; stop: string };

/** Suggest moving an added overnight stop further along, so a short day and the long day after it even out. */
export default function BalanceDays({ b }: { b: Balance }) {
  const [towns, setTowns] = useState<TownOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Which action is running; the transition's pending flag says whether it still is.
  const [mode, setMode] = useState<"finding" | "moving" | "keeping">("finding");
  const [pending, start] = useWork();
  const step = pending ? mode : "idle";
  const half = Math.round((b.aKm + b.bKm) / 2);
  const target = half - b.aKm; // km into the second day

  const find = () => {
    setMode("finding");
    start(async () => {
      setError(null);
      try {
        const r = await balanceTowns(b.legB, target);
        setTowns(r.towns.length ? r.towns : null);
        if (r.error) setError(r.towns.length ? r.error : `${r.error} Try again in a minute by tapping the button again.`);
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });
  };

  const use = (t: TownOption) => {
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
        <h2 className="text-[21px] leading-tight font-bold">A short day, then a long one</h2>
        <p className="mt-1 leading-snug">{b.labelA.split(" · ")[0]} is {b.aKm} km and {b.labelB.split(" · ")[0].toLowerCase()} is {b.bKm} km. Sleep further on than {b.stop} and each day is about {half} km.</p>
      </div>
      {!towns && (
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
                <span className="muted block">{b.labelA.split(" · ")[0]} about {b.aKm + t.km} km, {b.labelB.split(" · ")[0]} about {b.bKm - t.km} km</span>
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
