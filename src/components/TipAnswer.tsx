"use client";

import Link from "next/link";
import { useState } from "react";
import { answerTip } from "@/app/actions";
import { DISPUTE, type DisputeReason } from "@/lib/tips";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";

/** "Is this tip right?" (Jesse, Dec 30): one answer per rider, which they can change. */
export function TipAnswer({ id, answer, dispute }: { id: number; answer: boolean | null; dispute: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const look = (on: boolean) => `${on ? "btn" : "btn-ghost !min-h-14 !border-[#b9bcbe]"} flex-1`;
  return (
    <section>
      <h2 className="h2">Is this tip right?</h2>
      {answer !== null && <p className="mt-0.5 text-[15px] leading-snug text-muted">{answer ? "You agree with this tip." : "You disputed this tip."} You can change your answer.</p>}
      <Problem>{error}</Problem>
      <div className="mt-2.5 flex gap-2.5">
        <button type="button" className={look(answer !== false)} aria-pressed={answer === true} disabled={pending} onClick={() => work(async () => { setError((await answerTip(id, true)).error ?? null); })}>Agree</button>
        <Link href={dispute} className={look(answer === false)}>Dispute</Link>
      </div>
    </section>
  );
}

/** Why a rider disputes a tip: one tap, and a note if they like. */
export function DisputeForm({ id, back, start }: { id: number; back: string; start: { reason: DisputeReason; note: string } | null }) {
  const router = useRouter();
  const [reason, setReason] = useState<DisputeReason | null>(start?.reason ?? null);
  const [note, setNote] = useState(start?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const send = () => work(async () => {
    if (!reason) { setError("Choose what is wrong."); return; }
    const r = await answerTip(id, false, reason, note);
    if (r.error) setError(r.error); else router.push(back);
  });
  return (
    <div className="space-y-2.5">
      <div role="radiogroup" aria-label="What is wrong?" className="space-y-2">
        {DISPUTE.map((d) => <button key={d.reason} type="button" role="radio" aria-checked={reason === d.reason} className={`choice !min-h-12 !py-2.5 text-[17px] font-semibold ${reason === d.reason ? "choice-on" : ""}`} onClick={() => { setReason(d.reason); setError(null); }}>{d.label}</button>)}
      </div>
      <label className="block text-[15px] text-muted">Tell us more, if you like
        <textarea className="input mt-1 block !py-2 text-ink" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <Problem>{error}</Problem>
      <button type="button" className="btn w-full" disabled={pending} onClick={send}>Send</button>
      <p className="text-[15px] leading-snug text-muted">The tip stays until an admin has looked at it.</p>
    </div>
  );
}
