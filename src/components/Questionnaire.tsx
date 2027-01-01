"use client";

import { sendFeedback } from "@/app/accountActions";
import type { FormId, Question } from "@/lib/betaForms";
import { useRouter } from "@/lib/useGo";
import FeedbackForm from "./FeedbackForm";

/** One of the questionnaires of the beta test. */
export default function Questionnaire({ form, later, ...rest }: { form: FormId; title: string; questions: Question[]; later: boolean; back: string }) {
  const router = useRouter();
  return <FeedbackForm {...rest} send={(given) => sendFeedback(form, given)}
    exits={(busy) => later && <button type="button" className="lnk w-full justify-center" disabled={busy} onClick={() => router.push("/")}>Later</button>} />;
}
