import Link from "next/link";
import { dayName, myTest, openDays, openForm, ruleIsNew, ticks, until, waiting, type Tester } from "@/lib/beta";
import { FORMS } from "@/lib/betaForms";
import { today } from "@/lib/dates";
import RideQuestion from "./RideQuestion";
import RideRule from "./RideRule";
import { RowLink } from "./Screen";

const Box = ({ title, children, href, button }: { title: string; children: React.ReactNode; href: string; button: string }) => (
  <section className="rounded-[18px] bg-sand p-[18px]">
    <h2 className="text-[21px] leading-tight font-bold">{title}</h2>
    <div className="mt-1 mb-3.5 space-y-1.5 leading-snug break-words">{children}</div>
    <Link href={href} className="btn w-full">{button}</Link>
  </section>
);

/** What the beta test asks of the rider at this moment: "Did you ride?", feedback on a riding day, or a questionnaire. `trip`: on today's ride, so not for earlier days. */
export default async function BetaBox({ trip, test }: { trip?: string; test?: Tester | null }) {
  const t = test === undefined ? await myTest() : test;
  if (!t) return null;
  const now = today(), here = (d: { day: string }) => !trip || d.day === now;
  const days = (await openDays(t)).filter(here), [d] = waiting(t).filter(here), form = openForm(t);
  const ask = form && <Box title={FORMS[form].title} href={`/beta-test/${form}`} button="Give feedback"><p>{FORMS[form].sub}</p></Box>;
  if (!trip && await ruleIsNew(t)) return <><RideRule day={d?.day} until={d && dayName(until(d.day, d.offOn))} />{ask}</>;
  const ride = d && `Your ride ${d.day === now ? "today" : `on ${dayName(d.day)}`}`, last = d && dayName(until(d.day, d.offOn)), href = d && `/beta-test/ride/${d.day}${trip ? `?trip=${trip}` : ""}`;
  return (
    <>
      {d && (d.off
        ? <Box title={`${ride} was taken off the count`} href={href} button="Give feedback again"><p>Reason: {d.off}</p><p>Write it again by {last}, and the day counts.</p></Box>
        : <Box title={`${ride} doesn't count yet`} href={href} button="Give feedback"><p>Three short questions, about a minute. You have until {last}.</p></Box>)}
      <RideQuestion days={days} trip={trip} />
      {!d && ask}
    </>
  );
}

/** The line on My Trips: how far the rider is. */
export function BetaRow({ test }: { test: Tester }) {
  const n = ticks(test).filter(Boolean).length;
  return <section className="border-b border-line"><RowLink href="/beta-test" icon="flag" title={`Beta test: ${n} of 3 done`} sub={n === 3 ? "Your first 6 months are free" : "Finish by 28 February for 6 months free"} /></section>;
}
