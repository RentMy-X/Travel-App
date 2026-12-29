"use client";

import { useState } from "react";
import { saveUnits } from "@/app/actions";
import { type UnitChoice, unitsFor, unitsKey } from "@/lib/units";
import { useWork } from "@/lib/useWork";
import Option from "./Option";
import { Busy } from "./Spinner";

const DIST = [["km", "Kilometres"], ["mi", "Miles"]] as const, TEMP = [["C", "Celsius"], ["F", "Fahrenheit"]] as const;

/** Kilometres or miles, Celsius or Fahrenheit (Jesse, Dec 28), each with an example. */
export default function UnitsForm({ now }: { now: UnitChoice }) {
  const [pick, setPick] = useState(now);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, run] = useWork();
  const set = (c: Partial<UnitChoice>) => { setPick({ ...pick, ...c }); setSaved(false); };
  return (
    <div className="space-y-6">
      <section role="group" aria-label="Distances">
        <h2 className="h2 mb-2">Distances</h2>
        <div className="grid grid-cols-2 gap-2.5">{DIST.map(([k, title]) => <Option key={k} on={pick.dist === k} pick={() => set({ dist: k })} title={title} sub={unitsFor({ ...pick, dist: k }).d(380)} />)}</div>
      </section>
      <section role="group" aria-label="Temperatures">
        <h2 className="h2 mb-2">Temperatures</h2>
        <div className="grid grid-cols-2 gap-2.5">{TEMP.map(([k, title]) => <Option key={k} on={pick.temp === k} pick={() => set({ temp: k })} title={title} sub={unitsFor({ ...pick, temp: k }).temps(14, 27, "–", true)} />)}</div>
      </section>
      <div className="space-y-3">
        <button type="button" className="btn w-full" disabled={pending || unitsKey(pick) === unitsKey(now)}
          onClick={() => run(async () => {
            setError(null);
            try { const r = await saveUnits(pick); if (r.error) setError(r.error); else setSaved(true); } catch { setError("Not saved. Check your connection and try again."); }
          })}>
          {pending ? <Busy>Saving…</Busy> : "Save"}
        </button>
        {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
        {saved && <p role="status" className="font-semibold">Saved.</p>}
        <p className="muted">It only changes what you see. Your trips and fuel stops stay the same.</p>
      </div>
    </div>
  );
}
