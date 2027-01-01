/*
 * `need`: at least one must be picked. `none`: the option that goes with no other. `min`: the fewest characters.
 */
/**
 * The questionnaires of the beta test (approved by Jesse, Dec 28). The words can still change: every answer is saved with the question
 * as it was asked. Keep `k` the same for the same question, because the answers of all riders are counted by it.
 */
export type Question = { k: string; q: string; kind: "one" | "many" | "text"; options?: string[]; need?: boolean; none?: string; min?: number };
export type FormId = "first" | "last";
export type Answer = { k: string; q: string; a: string | string[] };
export type BetaForm = { name: string; title: string; sub: string; questions: Question[] };

const GPX_PART = "GPX file for my navigation app";
export const FORMS: Record<FormId, BetaForm> = {
  first: {
    name: "First rides", title: "How were your first rides?", sub: "3 questions, about a minute",
    questions: [
      { k: "booked", q: "How did you book the places where you slept?", kind: "many", need: true, options: ["Booking website", "Phone or email", "Just arrived", "Camped or stayed with friends", "I slept at home"] },
      { k: "packed", q: "Did you pack with the app's packing list?", kind: "one", options: ["Yes", "Partly", "No"] },
      { k: "other", q: "Which other app or website did you still need for this trip, and what for?", kind: "text" },
    ],
  },
  last: {
    name: "End of the test", title: "Your feedback on the beta test", sub: "7 questions, about 3 minutes",
    questions: [
      { k: "plan", q: "How easy was it to plan a trip?", kind: "one", options: ["Very easy", "Easy", "Difficult", "Very difficult"] },
      { k: "route", q: "How well did the route and the towns suit you?", kind: "one", options: ["Well", "Partly", "Not well", "I haven't ridden with it"] },
      { k: "used", q: "Which parts did you use? Pick all that apply.", kind: "many", options: ["Riding days and towns", "Fuel stops", "Twisty and gravel sections", GPX_PART, "Packing list"] },
      { k: "wrong", q: "What was wrong or hard to find?", kind: "text" },
      { k: "change", q: "What one thing should be added or changed?", kind: "text" },
      { k: "again", q: "Will you use the app for your next trip?", kind: "one", options: ["Yes", "Maybe", "No"] },
      { k: "price", q: "What would be a fair price per month?", kind: "one", options: ["I wouldn't pay for it", "Up to R80", "Up to R140", "More than R140"] },
    ],
  },
};
/** The feedback on one riding day, without which it doesn't count (Jesse, Jan 1). */
export const RIDE_FORM: BetaForm = {
  name: "Riding days", title: "Your ride", sub: "3 questions, about a minute",
  questions: [
    { k: "time", q: "How long did the ride take, compared with the app?", kind: "one", options: ["Shorter", "About the same", "Longer"] },
    { k: "wrong", q: "What did the app get wrong today?", kind: "many", need: true, none: "Nothing", options: ["Refueling", "The road surface", "The route", "Riding day too long or too short", "Making or exporting the GPX file", "Nothing"] },
    { k: "help", q: "What worked well, or what would have helped you today?", kind: "text", min: 40 },
  ],
};
/** The questions for one day. The route file is only asked about when the rider saved it, and an earlier day isn't "today". */
export const rideQuestions = (gpx: boolean, isToday: boolean): Question[] => RIDE_FORM.questions.map((x) => ({
  ...x, q: isToday ? x.q : x.q.replace(x.k === "wrong" ? " today?" : "today?", x.k === "wrong" ? "?" : "that day?"), options: x.options?.filter((o) => gpx || !o.includes("GPX")),
}));
/** How much was written, without the spaces that fill it up. */
export const written = (a: unknown) => (typeof a === "string" ? a.trim().replace(/\s+/g, " ").length : 0);
export const isForm = (x: string): x is FormId => Object.hasOwn(FORMS, x);
export const MAX_TEXT = 2000;

/** What a rider filled in, checked against the questions. `missing`: the first question that still needs an answer. */
export function readAnswers(questions: Question[], given: Record<string, unknown>): Answer[] | { missing: number } {
  const out: Answer[] = [];
  for (const [i, { k, q, kind, options = [], need, none, min = 0 }] of questions.entries()) {
    const a = given[k];
    if (kind === "one") {
      if (typeof a !== "string" || !options.includes(a)) return { missing: i + 1 };
      out.push({ k, q, a });
    } else if (kind === "many") {
      const picked = options.filter((o) => Array.isArray(a) && (a.includes(o) || (o === GPX_PART && a.includes("Send to Beeline")))); // what it was called until Jan 1, on a screen that was still open
      if ((need && !picked.length) || (none && picked.includes(none) && picked.length > 1)) return { missing: i + 1 };
      out.push({ k, q, a: picked });
    } else if (written(a) < min) return { missing: i + 1 };
    else out.push({ k, q, a: typeof a === "string" ? a.trim().slice(0, MAX_TEXT) : "" });
  }
  return out;
}
/** An answer in words, for the admin. */
export const answerText = (a: Answer["a"]) => (Array.isArray(a) ? a.join(", ") : a) || "No answer";
