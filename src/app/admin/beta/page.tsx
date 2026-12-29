import { notFound } from "next/navigation";
import OpenList from "@/components/OpenList";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import Tick from "@/components/Tick";
import { BETA, finished, testers, ticks, type Tester } from "@/lib/beta";
import { FORMS, type FormId } from "@/lib/betaForms";

const left = (t: Tester) => finished(t) ? "6 months free" : !t.planned ? "No trip planned yet" : t.ridden < BETA.days ? `${t.ridden} of ${BETA.days} days ridden` : "Last questionnaire to go";

/** Who has finished the beta test. The three ticks per tester, and nothing about their trips (Jesse, Dec 28). */
export default async function BetaTesters() {
  const all = await testers();
  if (!all) notFound(); // not an admin, or not in the database yet: db/0033_beta_test.sql
  const done = all.filter(finished), busy = all.filter((t) => !finished(t));
  const forms = (Object.keys(FORMS) as FormId[]).map((f) => [f, all.filter((t) => t.feedback[f]).length] as const);
  return (
    <>
      <ScreenHead back="/admin" title="Beta test" sub="Trip planned, two days ridden, feedback given" />
      <Screen className="space-y-6 !pb-16">
        {!all.length && <p>No riders have joined yet.</p>}
        <section>{([["Finished", done], ["Still busy", busy]] as const).map(([title, list]) => list.length > 0 && (
          <OpenList key={title} id={`beta-${title}`} title={title} count={list.length}>
            {list.map((t) => <RowLink key={t.id} href={`/admin/beta/${t.id}`} title={t.name} sub={left(t)} right={<span className="flex shrink-0 gap-1.5">{ticks(t).map((on, i) => <Tick key={i} on={on} small />)}</span>} />)}
          </OpenList>
        ))}</section>
        <section>
          <h2 className="h2 mb-2">All answers together</h2>
          {forms.map(([f, n]) => <RowLink key={f} href={`/admin/beta/answers/${f}`} title={FORMS[f].name} sub={n ? `${n} ${n === 1 ? "rider" : "riders"} answered` : "No answers yet"} />)}
        </section>
      </Screen>
    </>
  );
}
