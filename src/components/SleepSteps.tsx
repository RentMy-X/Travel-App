"use client";

import { useEffect, useRef, useState } from "react";
import { saveSleepAndPlans } from "@/app/actions";
import { withTyped } from "@/lib/activities";
import { ASK_SLEEPING } from "@/lib/sleeping";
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

/**
 * What is planned, and then where the rider sleeps, a screen per town (Jesse, Dec 29: nothing below the edge). Next saves (Jesse, Dec 31), also an
 * activity that is typed but not added yet. "Save and close" is on every screen, so that one town can be changed on a long trip.
 */
export default function SleepSteps({ tripId, stays, activities, accommodations, allActivities }: { tripId: number; stays: Sleep[]; activities: string[]; accommodations: string[]; allActivities: string[] }) {
  const router = useRouter(), back = `/trips/${tripId}/details`;
  const [step, setStep] = useState(0);
  const [sleeps, setSleeps] = useState(stays);
  const [acts, setActs] = useState(activities);
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  useEffect(() => { window.scrollTo(0, 0); }, []); // opened from a list further down: on a small phone its heading would sit behind the bar
  const s = step ? sleeps[step - 1] : null, last = step === sleeps.length; // the activities come before the towns
  const data = (a: string[]) => [sleeps.map(({ id, accommodation }) => ({ id, accommodation })), a] as const;
  const saved = useRef(JSON.stringify(data(acts)));
  const set = (accommodation: string | null) => setSleeps(sleeps.map((x) => (x.id === s?.id ? { ...x, accommodation } : x)));
  const go = (n: number) => { setError(null); setStep(n); window.scrollTo(0, 0); };
  const typed = () => { const a = withTyped(acts, other, allActivities); setActs(a); setOther(""); return a; };
  /** Saves what changed and then goes on; not saved: the rider stays here, with everything still filled in. */
  const save = (then: () => void) => {
    const now = data(typed()), key = JSON.stringify(now);
    setError(null);
    if (key === saved.current) return then();
    run(async () => {
      try {
        const r = await saveSleepAndPlans(tripId, ...now);
        if (r.error) return setError(r.error);
        saved.current = key;
        then();
      } catch { setError("Not saved. Check your connection and try again."); }
    });
  };
  const close = () => router.push(back);
  return (
    <>
      <ScreenHead title={ASK_SLEEPING ? "Sleeping and activities" : "Activities"} sub={sleeps.length ? `Step ${step + 1} of ${sleeps.length + 1}` : undefined} {...(step ? { onBack: () => { if (!pending) go(step - 1); } } : { back })} />
      <Screen>
        {!s ? (
          <section className="space-y-3">
            <div><h2 className="h2">Anything planned on this trip?</h2><p className="muted">Choose or add as many as you like.</p></div>
            <Chips options={[...new Set([...allActivities, ...acts])]} isOn={(o) => acts.includes(o)} pick={(o) => setActs(acts.includes(o) ? acts.filter((x) => x !== o) : [...acts, o])} />
            <div className="flex gap-2">
              <input className="input" aria-label="Add another activity" placeholder="Add another activity" maxLength={40} value={other} onChange={(e) => setOther(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!pending) typed(); } }} />
              <button type="button" className="btn-ghost" disabled={pending || !other.trim()} onClick={typed}>Add</button>
            </div>
          </section>
        ) : (
          <section key={s.id} className="space-y-3">
            <h2 className="h2">Sleeping in {s.place} <span className="text-base font-normal text-muted">{s.nights}</span></h2>
            <Chips options={accommodations} isOn={(o) => s.accommodation === o} pick={(o) => set(s.accommodation === o ? null : o)} />
            <input className="input" aria-label={`Another kind of place in ${s.place}`} placeholder="Or type another place to sleep" value={accommodations.includes(s.accommodation ?? "") ? "" : s.accommodation ?? ""} onChange={(e) => set(e.target.value || null)} />
          </section>
        )}
        <Problem>{error}</Problem>
        <div className="space-y-2.5">
          <button type="button" className="btn w-full" disabled={pending} onClick={() => save(last ? close : () => go(step + 1))}>{pending ? <Busy>Saving…</Busy> : last ? "Save" : "Next"}</button>
          {!last && <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save(close)}>Save and close</button>}
        </div>
        <p className="muted">Your packing list and clothing follow. Items you have already packed stay on the list.</p>
      </Screen>
    </>
  );
}
