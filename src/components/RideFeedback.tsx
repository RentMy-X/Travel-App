"use client";

import { useState } from "react";
import { answerRide, sendRideFeedback } from "@/app/accountActions";
import type { Question } from "@/lib/betaForms";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import FeedbackForm from "./FeedbackForm";
import { Problem } from "./Fields";
import { Screen, ScreenHead } from "./Screen";
import { Busy } from "./Spinner";

/** The questions about one riding day, without which it doesn't count. Both ways out go back without counting it (Jesse, Jan 1). */
export default function RideFeedback({ day, title, route, until, questions, back }: { day: string; title: string; route?: string; until: string; questions: Question[]; back: string }) {
  const router = useRouter();
  const [warn, setWarn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const notRidden = () => work(async () => {
    setError(null);
    const r = await answerRide(day, false);
    if ("error" in r) setError(r.error); else router.push(back);
  });
  const show = (w: boolean) => { setWarn(w); window.scrollTo(0, 0); };
  return (
    <FeedbackForm title={title} about={route} questions={questions} back={back} send={(given) => sendRideFeedback(day, given)}
      exits={(busy) => (
        <div className="!mt-1">
          <button type="button" className="lnk w-full justify-center" disabled={busy || pending} onClick={() => show(true)}>I have no feedback</button>
          <button type="button" className="lnk w-full justify-center" disabled={busy || pending} onClick={notRidden}>{pending ? <Busy>Saving</Busy> : "I didn't actually ride this day"}</button>
          <Problem>{error}</Problem>
        </div>
      )}
      instead={warn && (
        <>
          <ScreenHead title={title} sub={route} onBack={() => show(false)} />
          <Screen>
            <section className="rounded-[18px] bg-sand p-[18px]">
              <h2 className="text-[21px] leading-tight font-bold">Without feedback, this day won&apos;t count</h2>
              <p className="mt-1 mb-3.5 leading-snug">You can still give feedback until {until}. After that, it&apos;s no longer possible for this day.</p>
              <button type="button" className="btn w-full" onClick={() => show(false)}>Give feedback</button>
              <button type="button" className="btn-ghost mt-3 w-full !border-[#b9bcbe] !text-[18px]" onClick={() => router.push(back)}>Leave it for now</button>
            </section>
          </Screen>
        </>
      )} />
  );
}
