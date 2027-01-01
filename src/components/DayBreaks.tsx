"use client";

import { useState } from "react";
import { setBreaks } from "@/app/actions";
import { BREAKS, breakText, dayFits, type DayTime } from "@/lib/breaks";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import Option from "./Option";
import { Busy } from "./Spinner";

/** How long the rider wants to stop on this day, and whether riding and breaks together fit the daylight (Jesse, Jan 1). On a low phone the answers stand two by two, so that all stays in view. */
export default function DayBreaks({ legId, base, now, time }: { legId: number; base: string; now: number; time: DayTime }) {
  const router = useRouter();
  const [min, setMin] = useState(now);
  const [pending, start] = useWork();
  const [error, setError] = useState<string | null>(null);
  const fit = dayFits(time, min);
  const save = () => start(async () => {
    setError(null);
    try { const r = await setBreaks(legId, min || null); if (r.error) setError(r.error); else router.push(base); } catch { setError("Not saved. Check your connection and try again."); }
  });
  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 [@media(max-height:760px)]:grid-cols-2" role="group" aria-label="Time for breaks">
        {[0, ...BREAKS].map((m) => <Option key={m} on={m === min} pick={() => { setError(null); setMin(m); }} title={m ? breakText(m) : "No breaks planned"} />)}
      </div>
      <section aria-live="polite" className={`rounded-2xl px-4 py-3.5 ${fit.late ? "bg-[#fff3ea]" : "bg-[#eaf5ee]"}`}>
        <h2 className="text-[17px] leading-snug font-bold">{fit.title}</h2>
        <p className="mt-1 leading-snug">{fit.text}{fit.late && min > 0 && " You can still save it, and no day is added."}</p>
      </section>
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <button type="button" className="btn w-full" disabled={pending} onClick={save}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
    </div>
  );
}
