/**
 * The questionnaires of the beta test (approved by Jesse, Dec 28). The words can still change: every answer is saved with the question
 * as it was asked. Keep `k` the same for the same question, because the answers of all riders are counted by it.
 */
export type Question = { k: string; q: string; kind: "one" | "many" | "text"; options?: string[] };
export type FormId = "first" | "last";
export type Answer = { k: string; q: string; a: string | string[] };
export type BetaForm = { name: string; title: string; sub: string; questions: Question[] };

export const FORMS: Record<FormId, BetaForm> = {
  first: {
    name: "First rides", title: "How were your first rides?", sub: "3 questions, about a minute",
    questions: [
      { k: "days", q: "How long were the riding days the app planned?", kind: "one", options: ["Too short", "About right", "Too long"] },
      { k: "fuel", q: "Could you refuel where the app said?", kind: "one", options: ["Yes, everywhere", "Not everywhere", "I didn't use the fuel stops"] },
      { k: "wrong", q: "What went wrong, or annoyed you?", kind: "text" },
    ],
  },
  last: {
    name: "End of the test", title: "Your feedback on the beta test", sub: "7 questions, about 3 minutes",
    questions: [
      { k: "plan", q: "How easy was it to plan a trip?", kind: "one", options: ["Very easy", "Easy", "Difficult", "Very difficult"] },
      { k: "route", q: "How well did the route and the towns suit you?", kind: "one", options: ["Well", "Partly", "Not well", "I haven't ridden with it"] },
      { k: "used", q: "Which parts did you use? Pick all that apply.", kind: "many", options: ["Riding days and towns", "Fuel stops", "Twisty and gravel sections", "Send to Beeline", "Packing list"] },
      { k: "wrong", q: "What was wrong or hard to find?", kind: "text" },
      { k: "change", q: "What one thing should be added or changed?", kind: "text" },
      { k: "again", q: "Will you use the app for your next trip?", kind: "one", options: ["Yes", "Maybe", "No"] },
      { k: "price", q: "What would be a fair price per month?", kind: "one", options: ["I wouldn't pay for it", "Up to R80", "Up to R140", "More than R140"] },
    ],
  },
};
export const isForm = (x: string): x is FormId => Object.hasOwn(FORMS, x);
export const MAX_TEXT = 2000;

/** What a rider filled in, checked against the questions. `missing`: the first question that still needs an answer. */
export function readAnswers(form: FormId, given: Record<string, unknown>): Answer[] | { missing: number } {
  const out: Answer[] = [];
  for (const [i, { k, q, kind, options = [] }] of FORMS[form].questions.entries()) {
    const a = given[k];
    if (kind === "one") {
      if (typeof a !== "string" || !options.includes(a)) return { missing: i + 1 };
      out.push({ k, q, a });
    } else if (kind === "many") out.push({ k, q, a: options.filter((o) => Array.isArray(a) && a.includes(o)) });
    else out.push({ k, q, a: typeof a === "string" ? a.trim().slice(0, MAX_TEXT) : "" });
  }
  return out;
}
/** An answer in words, for the admin. */
export const answerText = (a: Answer["a"]) => (Array.isArray(a) ? a.join(", ") : a) || "No answer";
