"use client";

import { useState } from "react";
import { MAX_TEXT, written, type Question } from "@/lib/betaForms";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import Option from "./Option";
import { Screen, ScreenHead } from "./Screen";
import { Busy } from "./Spinner";

/** A questionnaire of the beta test, one question per screen, so that nothing sits below the edge (Jesse, Dec 29). `about`: after the number of the question. `exits`: the ways out, under the button. `instead`: another screen in its place for a moment, without losing what was filled in. */
export default function FeedbackForm({ title, about, questions, send, exits, instead, back }: { title: string; about?: string; questions: Question[]; send: (given: Record<string, unknown>) => Promise<{ missing?: number; error?: string }>; exits?: (busy: boolean) => React.ReactNode; instead?: React.ReactNode; back: string }) {
  const [step, setStep] = useState(0);
  const [given, setGiven] = useState<Record<string, string | string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const { k, q, kind, options, need, none, min = 0 } = questions[step], last = step === questions.length - 1;
  const many = (given[k] ?? []) as string[];
  const set = (a: string | string[]) => { setError(null); setGiven((g) => ({ ...g, [k]: a })); };
  const go = (n: number) => { setError(null); setStep(n); window.scrollTo(0, 0); };
  const toggle = (o: string) => set(many.includes(o) ? many.filter((x) => x !== o) : o === none ? [o] : [...many.filter((x) => x !== none), o]);
  const length = written(given[k]);
  const unanswered = (n: number) => questions[n - 1].min ? `Please write at least ${questions[n - 1].min} characters.` : `Question ${n} has no answer yet.`;
  const next = () => {
    if (kind === "one" ? !given[k] : kind === "many" ? need && !many.length : length < min) return setError(unanswered(step + 1));
    if (!last) return go(step + 1);
    work(async () => {
      setError(null);
      const r = await send(given);
      if (r.missing) { go(r.missing - 1); setError(unanswered(r.missing)); }
      else if (r.error) setError(r.error);
    });
  };
  if (instead) return <>{instead}</>;
  return (
    <>
      <ScreenHead title={title} sub={<span className="block truncate">{`Question ${step + 1} of ${questions.length}${about ? `. ${about}` : ""}`}</span>} {...(step ? { onBack: () => { if (!pending) go(step - 1); } } : { back })} />
      <Screen>
        <section key={k} aria-labelledby={`q-${k}`}>
          <h2 id={`q-${k}`} className="h2 mb-2.5">{q}</h2>
          {kind === "text"
            ? <><textarea className="input min-h-[140px] !border-[#b9bcbe] !text-[17px]" aria-labelledby={`q-${k}`} maxLength={MAX_TEXT} placeholder={min ? undefined : "Leave this empty if there is nothing"} value={(given[k] as string) ?? ""} onChange={(e) => set(e.target.value)} />
              {min > 0 && <p className="mt-1.5 text-[15px] leading-snug text-muted">{length} {length === 1 ? "character" : "characters"}, at least {min} needed</p>}</>
            : <div className={`space-y-1.5 ${options!.length > 5 ? "[&>button]:min-h-[46px] [&>button]:py-2" : "[&>button]:min-h-[50px]"}`}>{options!.map((o) => kind === "one"
              ? <Option key={o} title={o} on={given[k] === o} pick={() => set(o)} />
              : <Option key={o} title={o} many on={many.includes(o)} pick={() => toggle(o)} />)}</div>}
        </section>
        <Problem>{error}</Problem>
        <button type="button" className="btn w-full" disabled={pending} onClick={next}>{pending ? <Busy>Sending</Busy> : last ? "Send" : "Next"}</button>
        {exits?.(pending)}
      </Screen>
    </>
  );
}
