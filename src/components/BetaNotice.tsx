"use client";

import { understood } from "@/app/accountActions";
import { NOTICE } from "@/lib/notice";
import { useWork } from "@/lib/useWork";
import Door, { Sand } from "./Door";
import { Busy } from "./Spinner";

/** Every rider accepts this before anything else, and again when something important in it changes (Jesse, Dec 28). `again`: a rider who already uses the app. */
export default function BetaNotice({ again }: { again?: boolean }) {
  const [pending, work] = useWork();
  return (
    <Door title={NOTICE.title} sub={again ? "Please read and accept this to carry on. Your trips stay as they are." : "Please read this first."}>
      <p className="text-[17px] leading-snug">{NOTICE.intro}</p>
      <Sand title={NOTICE.checkTitle}>
        {NOTICE.checks.map(([what, text]) => <p key={what}><b>{what}</b> {text}</p>)}
      </Sand>
      <p className="leading-snug"><b>{NOTICE.decide[0]}</b> {NOTICE.decide[1]}</p>
      <p className="leading-snug">{NOTICE.report}</p>
      <button type="button" className="btn mt-auto w-full" disabled={pending} onClick={() => work(async () => { await understood(NOTICE.version); })}>{pending ? <Busy>One moment</Busy> : NOTICE.button}</button>
    </Door>
  );
}
