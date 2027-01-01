import { notFound } from "next/navigation";
import ChangeRide from "@/components/ChangeRide";
import { RowBody, RowLink, Screen, ScreenHead } from "@/components/Screen";
import Tick from "@/components/Tick";
import { BETA, counts, dayName, myTest, openForm, ticks, until, waiting, type SaidDay } from "@/lib/beta";
import { FORMS } from "@/lib/betaForms";
import { today } from "@/lib/dates";

/** For a tester: what earns the 6 free months, what is done and what is left. */
export default async function BetaTest() {
  const t = await myTest();
  if (!t?.offer) notFound();
  const [planned, ridden, feedback] = ticks(t), form = openForm(t), asks = waiting(t);
  const state = (d: SaidDay) => !d.rode ? "not ridden" : counts(d) ? "counts" : asks.includes(d) ? (d.off ? `taken off the count. ${d.off} Write your feedback again by ${dayName(until(d.day, d.offOn))}.` : `feedback needed by ${dayName(until(d.day))}`) : d.off ? `taken off the count. ${d.off}` : "no feedback, so it doesn't count";
  const later = feedback ? "Done" : today() > BETA.end ? "The last questionnaire is closed." : "The last questionnaire opens on 15 February.";
  return (
    <>
      <ScreenHead back="/" title="Beta test" sub="Finish by 28 February 2027" />
      <Screen className="space-y-5 !pb-24">
        <p className="text-[17px] leading-snug">{planned && ridden && feedback ? "You did all three, thank you! Your first 6 months are free, from the day the app officially opens." : "Do these three things and your first 6 months are free, from the day the app officially opens."}</p>
        <section>
          <div className="row active:!bg-transparent"><RowBody icon={<Tick on={planned} n={1} />} title="Plan a real trip" sub={planned ? "Done" : "With dates, on your motorcycle"} right={<span />} /></div>
          <div className="row active:!bg-transparent"><RowBody icon={<Tick on={ridden} n={2} />} title="Ride two days and give feedback on each" sub={ridden ? "Done" : `${t.ridden} of ${BETA.days} days. Give feedback within 3 days after the ride. The days can be from different trips.`} right={<span />} /></div>
          {form ? <RowLink href={`/beta-test/${form}`} icon={<Tick on={feedback} n={3} />} title="Answer the questionnaire" sub={`${FORMS[form].name}: ${FORMS[form].sub}`} /> : <div className="row active:!bg-transparent"><RowBody icon={<Tick on={feedback} n={3} />} title="Answer the questionnaire" sub={later} right={<span />} /></div>}
        </section>
        {t.said.length > 0 && <section><h2 className="h2 mb-2">Your riding days</h2>{t.said.map((d) => <ChangeRide key={d.day} day={d.day} label={dayName(d.day)} state={state(d)} rode={d.rode} ask={asks.includes(d)} late={!d.answers && until(d.day, d.offOn) < today()} />)}</section>}
        <p className="text-[15px] leading-snug text-muted">The app doesn&apos;t follow where you ride. The person who invited you sees these three ticks, your riding days with your feedback, whether you opened the route on those days, and your questionnaires. They also see how long ago you last opened the app.</p>
      </Screen>
    </>
  );
}
