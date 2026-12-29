"use client";

import { useState } from "react";
import { understood } from "@/app/accountActions";
import { NOTICE } from "@/lib/notice";
import { useWork } from "@/lib/useWork";
import Door, { Sand } from "./Door";
import { Busy } from "./Spinner";

/**
 * Every rider accepts this before anything else, and again when something important in it changes (Jesse, Dec 28). On two screens, so that nothing of
 * it is below the edge (Jesse, Dec 29); accepting is only on the second. `again`: a rider who already uses the app.
 */
export default function BetaNotice({ again }: { again?: boolean }) {
  const [pending, work] = useWork();
  const [step, setStep] = useState(0);
  const go = (n: number) => { setStep(n); window.scrollTo(0, 0); };
  if (!step) return (
    <Door title={NOTICE.title} sub={again ? "Please read and accept this to carry on. Your trips stay as they are." : "Please read this first."}>
      <p className="leading-snug">{NOTICE.intro}</p>
      <Sand title={NOTICE.checkTitle}>
        {NOTICE.checks.map(([what, text]) => <p key={what}><b>{what}</b> {text}</p>)}
      </Sand>
      <button type="button" className="btn mt-auto w-full" onClick={() => go(1)}>Next</button>
    </Door>
  );
  return (
    <Door title={NOTICE.title}>
      <p className="text-[19px] leading-snug"><b>{NOTICE.decide[0]}</b> {NOTICE.decide[1]}</p>
      <p className="text-[17px] leading-snug">{NOTICE.report}</p>
      <div className="mt-auto space-y-1">
        <button type="button" className="btn w-full" disabled={pending} onClick={() => work(async () => { await understood(NOTICE.version); })}>{pending ? <Busy>One moment</Busy> : NOTICE.button}</button>
        <button type="button" className="lnk w-full justify-center" disabled={pending} onClick={() => go(0)}>Back</button>
      </div>
    </Door>
  );
}
