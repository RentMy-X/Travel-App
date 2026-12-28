"use client";

import { useRouter } from "@/lib/useGo";
import { useState } from "react";
import { tellRoad } from "@/app/actions";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import Option from "./Option";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";

const ANSWERS = [["tar", "Tar"], ["gravel", "Gravel or dirt"], ["unknown", "I don't know"]] as const;

/** A rider's answer about a part of the road, from and to in km from the start of the day. */
export default function RoadForm({ legId, from, to, most, is, back }: { legId: number; from: number; to: number; most: number; is: "tar" | "gravel" | "unknown"; back: string }) {
  const u = useUnits();
  const router = useRouter();
  const [answer, setAnswer] = useState(is);
  const [part, setPart] = useState<{ from: string; to: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  // Left alone, an end stays exactly where it was; the last mile of a day can round to just past its end.
  const kmAt = (text: string, was: number) => Math.min(most, u.typed(Number(text), was));
  const save = () => work(async () => {
    setError(null);
    try {
      const r = await tellRoad(legId, part ? kmAt(part.from, from) : from, part ? kmAt(part.to, to) : to, answer);
      if (r.error) setError(r.error); else router.push(back);
    } catch { setError("That didn't go through. Try again."); }
  });
  const km = (k: "from" | "to", label: string) => (
    <label className="flex-1 font-semibold">{label}
      <input className="input mt-1.5" type="number" inputMode="numeric" min={0} max={u.n(most)} value={part![k]} onChange={(e) => setPart({ ...part!, [k]: e.target.value })} />
    </label>
  );
  return (
    <>
      <div className="space-y-2.5" role="group" aria-label="What is this road like?">
        {ANSWERS.map(([k, text]) => <Option key={k} on={answer === k} pick={() => setAnswer(k)} title={text} />)}
      </div>
      {part ? (
        <div>
          <div className="flex gap-3">{km("from", `From, ${u.unit}`)}{km("to", `To, ${u.unit}`)}</div>
          <p className="mt-1.5 text-[15px] leading-snug text-muted">Counted from the start of the day.</p>
          <button type="button" className="lnk" onClick={() => setPart(null)}>All of it is like this</button>
        </div>
      ) : <button type="button" className="lnk" onClick={() => setPart({ from: String(u.n(from)), to: String(u.n(to)) })}>Only part of it is like this</button>}
      <p className="leading-snug text-muted">Your own trips use your answer at once. Other riders see it after it has been checked.</p>
      <Problem>{error}</Problem>
      <button type="button" className="btn w-full" disabled={pending || (!!part && (part.from === "" || part.to === ""))} onClick={save}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
    </>
  );
}
