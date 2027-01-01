import Link from "next/link";
import { myQuestions } from "@/lib/tipQuestions";

/** At the top when the app opens: an admin asked something about the rider's tip (Jesse, Jan 1 2027). It stays until it is answered, or the tip is approved or declined. */
export default async function QuestionBox() {
  const [t, ...more] = await myQuestions();
  if (!t) return null;
  const town = t.place?.split(",")[0], where = town ? (/^near /i.test(town) ? ` ${town[0].toLowerCase()}${town.slice(1)}` : ` in ${town}`) : "";
  return (
    <section role="status" className="rounded-[18px] bg-sun-light p-[18px]">
      <h2 className="text-[21px] leading-tight font-bold">{more.length ? `Questions about ${more.length + 1} of your tips` : "A question about your tip"}</h2>
      <p className="mt-1 text-[17px] leading-snug break-words">{more.length ? "An admin wants to know more before other riders see them." : `An admin wants to know more about your tip${where} before other riders see it.`}</p>
      <Link href={`/tips/${t.id}/question`} className="btn mt-3.5 w-full">Answer</Link>
    </section>
  );
}
