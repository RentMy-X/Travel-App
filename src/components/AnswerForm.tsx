"use client";

import { useEffect, useState } from "react";
import { answerQuestion } from "@/app/actions";
import type { Tip } from "@/lib/tips";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import { Busy } from "./Spinner";
import { openTip } from "./TipHost";

/** The rider's answer to an admin, with the tip itself beside it: other riders only see the tip. */
export default function AnswerForm({ tip }: { tip: Tip }) {
  const [answer, setAnswer] = useState(""), [note, setNote] = useState(tip.note);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  useEffect(() => setNote(tip.note), [tip.note]); // changed on the tip's own screen
  const send = () => work(async () => {
    if (!answer.trim()) return setError("Write your answer first.");
    try { setError((await answerQuestion(tip.id, answer, note)).error ?? null); } catch { setError("Your answer wasn't sent. Check your signal and try again."); }
  });
  return (
    <>
      <label className="block text-[15px] font-semibold">Your answer
        <textarea className="input mt-1 block !py-2 font-normal" rows={2} maxLength={1000} value={answer} onChange={(e) => { setAnswer(e.target.value); setError(null); }} />
      </label>
      <label className="block text-[15px] font-semibold">Your tip, as other riders will see it
        <textarea className="input mt-1 block !py-2 font-normal" rows={2} maxLength={2000} value={note} onChange={(e) => { setNote(e.target.value); setError(null); }} />
      </label>
      <button type="button" className="lnk !min-h-11" disabled={pending} onClick={() => openTip({ ...tip, note, station: tip.radius_m !== 300 })}>Change the place, kind or photo</button>
      <Problem>{error}</Problem>
      <button type="button" className="btn w-full" disabled={pending} onClick={send}>{pending ? <Busy>Sending</Busy> : "Send"}</button>
      <p className="text-[15px] leading-snug text-muted">Only admins see your answer. Other riders see your tip once it is approved.</p>
    </>
  );
}
