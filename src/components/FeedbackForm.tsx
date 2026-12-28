"use client";

import { useRef, useState } from "react";
import { sendFeedback } from "@/app/accountActions";
import { MAX_TEXT, type FormId, type Question } from "@/lib/betaForms";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import Option from "./Option";
import { Busy } from "./Spinner";

/** A questionnaire of the beta test. */
export default function FeedbackForm({ form, questions, later }: { form: FormId; questions: Question[]; later: boolean }) {
  const router = useRouter();
  const [given, setGiven] = useState<Record<string, string | string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const parts = useRef<(HTMLElement | null)[]>([]);
  const set = (k: string, a: string | string[]) => { setError(null); setGiven((g) => ({ ...g, [k]: a })); };
  const send = () => work(async () => {
    setError(null);
    const r = await sendFeedback(form, given);
    if (r.missing) { setError(`Question ${r.missing} has no answer yet.`); parts.current[r.missing - 1]?.scrollIntoView({ block: "center" }); }
    else if (r.error) setError(r.error);
  });
  return (
    <>
      {questions.map(({ k, q, kind, options }, i) => {
        const many = (given[k] ?? []) as string[];
        return (
          <section key={k} ref={(el) => { parts.current[i] = el; }} className="scroll-mt-24 border-t border-line pt-4" aria-labelledby={`q-${k}`}>
            <h2 id={`q-${k}`} className="h2 mb-2.5">{i + 1}. {q}</h2>
            {kind === "text"
              ? <textarea className="input min-h-[92px] !border-[#b9bcbe] !text-[17px]" aria-labelledby={`q-${k}`} maxLength={MAX_TEXT} placeholder="Leave this empty if there is nothing" value={(given[k] as string) ?? ""} onChange={(e) => set(k, e.target.value)} />
              : <div className="space-y-2">{options!.map((o) => kind === "one"
                ? <Option key={o} title={o} on={given[k] === o} pick={() => set(k, o)} />
                : <Option key={o} title={o} many on={many.includes(o)} pick={() => set(k, many.includes(o) ? many.filter((x) => x !== o) : [...many, o])} />)}</div>}
          </section>
        );
      })}
      <Problem>{error}</Problem>
      <button type="button" className="btn w-full" disabled={pending} onClick={send}>{pending ? <Busy>Sending</Busy> : "Send"}</button>
      {later && <button type="button" className="lnk w-full justify-center" disabled={pending} onClick={() => router.push("/")}>Later</button>}
    </>
  );
}
