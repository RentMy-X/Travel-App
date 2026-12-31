"use client";

import { useState } from "react";
import { sendFeedback } from "@/app/accountActions";
import { MAX_TEXT, type FormId, type Question } from "@/lib/betaForms";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import Option from "./Option";
import { Screen, ScreenHead } from "./Screen";
import { Busy } from "./Spinner";

/** A questionnaire of the beta test, one question per screen, so that nothing sits below the edge (Jesse, Dec 29). */
export default function FeedbackForm({ form, title, questions, later, back }: { form: FormId; title: string; questions: Question[]; later: boolean; back: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [given, setGiven] = useState<Record<string, string | string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const { k, q, kind, options } = questions[step], last = step === questions.length - 1;
  const many = (given[k] ?? []) as string[];
  const set = (a: string | string[]) => { setError(null); setGiven((g) => ({ ...g, [k]: a })); };
  const go = (n: number) => { setError(null); setStep(n); window.scrollTo(0, 0); };
  const unanswered = (n: number) => `Question ${n} has no answer yet.`;
  const next = () => {
    if (kind === "one" && !given[k]) return setError(unanswered(step + 1));
    if (!last) return go(step + 1);
    work(async () => {
      setError(null);
      const r = await sendFeedback(form, given);
      if (r.missing) { go(r.missing - 1); setError(unanswered(r.missing)); }
      else if (r.error) setError(r.error);
    });
  };
  return (
    <>
      <ScreenHead title={title} sub={`Question ${step + 1} of ${questions.length}`} {...(step ? { onBack: () => { if (!pending) go(step - 1); } } : { back })} />
      <Screen>
        <section key={k} aria-labelledby={`q-${k}`}>
          <h2 id={`q-${k}`} className="h2 mb-2.5">{q}</h2>
          {kind === "text"
            ? <textarea className="input min-h-[140px] !border-[#b9bcbe] !text-[17px]" aria-labelledby={`q-${k}`} maxLength={MAX_TEXT} placeholder="Leave this empty if there is nothing" value={(given[k] as string) ?? ""} onChange={(e) => set(e.target.value)} />
            : <div className="space-y-1.5 [&>button]:min-h-[50px]">{options!.map((o) => kind === "one"
              ? <Option key={o} title={o} on={given[k] === o} pick={() => set(o)} />
              : <Option key={o} title={o} many on={many.includes(o)} pick={() => set(many.includes(o) ? many.filter((x) => x !== o) : [...many, o])} />)}</div>}
        </section>
        <Problem>{error}</Problem>
        <button type="button" className="btn w-full" disabled={pending} onClick={next}>{pending ? <Busy>Sending</Busy> : last ? "Send" : "Next"}</button>
        {later && <button type="button" className="lnk w-full justify-center" disabled={pending} onClick={() => router.push("/")}>Later</button>}
      </Screen>
    </>
  );
}
