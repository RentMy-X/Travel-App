import Link from "next/link";
import { BETA, myTest, openDays, openForm, ticks, type Tester } from "@/lib/beta";
import { FORMS } from "@/lib/betaForms";
import { today } from "@/lib/dates";
import RideQuestion from "./RideQuestion";
import { RowLink } from "./Screen";

/** What the beta test asks of the rider at this moment: "Did you ride?", or a questionnaire. `onlyToday`: on today's ride, not for earlier days. */
export default async function BetaBox({ onlyToday = false, test }: { onlyToday?: boolean; test?: Tester | null }) {
  const t = test === undefined ? await myTest() : test;
  if (!t) return null;
  const now = today(), days = (await openDays(t)).filter((d) => !onlyToday || d.day === now), form = openForm(t);
  return (
    <>
      <RideQuestion days={days} need={BETA.days} />
      {form && (
        <section className="rounded-[18px] bg-sand p-[18px]">
          <h2 className="text-[21px] leading-tight font-bold">{FORMS[form].title}</h2>
          <p className="mt-1 mb-3.5 leading-snug">{FORMS[form].sub}</p>
          <Link href={`/beta-test/${form}`} className="btn w-full">Give feedback</Link>
        </section>
      )}
    </>
  );
}

/** The line on My Trips: how far the rider is. */
export function BetaRow({ test }: { test: Tester }) {
  const n = ticks(test).filter(Boolean).length;
  return <section className="border-b border-line"><RowLink href="/beta-test" icon="flag" title={`Beta test: ${n} of 3 done`} sub={n === 3 ? "Your first 6 months are free" : "Finish by 28 February for 6 months free"} /></section>;
}
