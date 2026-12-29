"use client";

import { useState } from "react";
import { saveSleepAndPlans } from "@/app/actions";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import { Screen, ScreenHead } from "./Screen";
import { Busy } from "./Spinner";

function Chips({ options, isOn, pick }: { options: string[]; isOn: (o: string) => boolean; pick: (o: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => <button key={o} type="button" aria-pressed={isOn(o)} className={`chip ${isOn(o) ? "chip-on" : ""}`} onClick={() => pick(o)}>{o}</button>)}
    </div>
  );
}

export type Sleep = { id: number; place: string; nights: string; accommodation: string | null };

/** Where the rider sleeps, a screen per town, and then what is planned (Jesse, Dec 29: nothing below the edge). Save is on every screen, so that one town can be changed on a long trip. */
export default function SleepSteps({ tripId, stays, activities, accommodations, allActivities }: { tripId: number; stays: Sleep[]; activities: string[]; accommodations: string[]; allActivities: string[] }) {
  const router = useRouter(), back = `/trips/${tripId}/details`;
  const [step, setStep] = useState(0);
  const [sleeps, setSleeps] = useState(stays);
  const [acts, setActs] = useState(activities);
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  const s = sleeps[step], last = step === sleeps.length; // the activities come after the towns
  const set = (accommodation: string | null) => setSleeps(sleeps.map((x) => (x.id === s.id ? { ...x, accommodation } : x)));
  const go = (n: number) => { setError(null); setStep(n); window.scrollTo(0, 0); };
  const save = () => run(async () => {
    setError(null);
    try {
      const r = await saveSleepAndPlans(tripId, sleeps.map(({ id, accommodation }) => ({ id, accommodation })), other.trim() ? [...acts, other.trim()] : acts);
      if (r.error) setError(r.error); else router.push(back);
    } catch { setError("Not saved. Check your connection and try again."); }
  });
  return (
    <>
      <ScreenHead title="Sleeping and activities" sub={sleeps.length ? `Step ${step + 1} of ${sleeps.length + 1}` : undefined} {...(step ? { onBack: () => { if (!pending) go(step - 1); } } : { back })} />
      <Screen>
        {last ? (
          <section className="space-y-3">
            <h2 className="h2">Anything planned?</h2>
            <Chips options={[...new Set([...allActivities, ...acts])]} isOn={(o) => acts.includes(o)} pick={(o) => setActs(acts.includes(o) ? acts.filter((x) => x !== o) : [...acts, o])} />
            <div className="flex gap-2">
              <input className="input" aria-label="Add another activity" placeholder="Add another activity" value={other} onChange={(e) => setOther(e.target.value)} />
              <button type="button" className="btn-ghost" disabled={!other.trim()} onClick={() => { setActs([...new Set([...acts, other.trim()])]); setOther(""); }}>Add</button>
            </div>
          </section>
        ) : (
          <section key={s.id} className="space-y-3">
            <h2 className="h2">{s.place} <span className="text-base font-normal text-muted">{s.nights}</span></h2>
            <Chips options={accommodations} isOn={(o) => s.accommodation === o} pick={(o) => set(s.accommodation === o ? null : o)} />
            <input className="input" aria-label={`Another kind of place in ${s.place}`} placeholder="Or type another" value={accommodations.includes(s.accommodation ?? "") ? "" : s.accommodation ?? ""} onChange={(e) => set(e.target.value || null)} />
          </section>
        )}
        <Problem>{error}</Problem>
        <div className="space-y-2.5">
          {!last && <button type="button" className="btn w-full" disabled={pending} onClick={() => go(step + 1)}>Next</button>}
          <button type="button" className={`${last ? "btn" : "btn-ghost"} w-full`} disabled={pending} onClick={save}>{pending ? <Busy>Saving…</Busy> : last ? "Save" : "Save and close"}</button>
        </div>
        <p className="muted">Your packing list and clothing follow. Items you have already packed stay on the list.</p>
      </Screen>
    </>
  );
}
