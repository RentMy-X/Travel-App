import { notFound } from "next/navigation";
import OpenList from "@/components/OpenList";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import Tick from "@/components/Tick";
import { BETA, finished, progress, stages, testers, ticks, type Tester } from "@/lib/beta";
import { FORMS, type FormId } from "@/lib/betaForms";

const left = (t: Tester) => finished(t) ? "6 months free" : !t.planned ? "No trip planned yet" : t.ridden < BETA.days ? `${t.ridden} of ${BETA.days} days ridden` : "Last questionnaire to go";

/** How far the beta test is, and who has finished it. The three ticks per tester, and nothing about their trips (Jesse, Dec 28). */
export default async function BetaTesters() {
  const all = await testers();
  if (!all) notFound(); // not an admin, or not in the database yet: db/0033_beta_test.sql
  const done = all.filter(finished), busy = all.filter((t) => !finished(t));
  const forms = (Object.keys(FORMS) as FormId[]).map((f) => [f, all.filter((t) => t.feedback[f]).length] as const);
  return (
    <>
      <ScreenHead back="/admin" title="Beta test" sub="Trip planned, two days ridden, feedback given" />
      <Screen className="space-y-6 !pb-16">
        {!all.length ? <p>No riders have joined yet.</p> : (
          <section>
            <p className="flex items-baseline gap-2.5"><b className="text-[40px] leading-none tracking-tight">{progress(all)}%</b><span className="text-[17px] leading-snug">of the beta test is done</span></p>
            <div aria-hidden className="mt-3 h-2.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-[#15803d]" style={{ width: `${progress(all)}%` }} /></div>
            <dl className="mt-4">{stages(all).map(([name, n]) => <div key={name} className="flex justify-between gap-3 border-t border-line py-2 text-[17px] leading-snug"><dt>{name}</dt><dd className="font-bold">{n}</dd></div>)}
              <div className="flex justify-between gap-3 border-t border-line py-2 text-[17px] leading-snug text-muted"><dt>All testers</dt><dd className="font-bold">{all.length}</dd></div>
            </dl>
            <p className="text-[15px] leading-snug text-muted">Three steps per tester. One of the two riding days counts as half a step.</p>
          </section>
        )}
        <section>{([["Finished", done], ["Still busy", busy]] as const).map(([title, list]) => list.length > 0 && (
          <OpenList key={title} id={`beta-${title}`} title={title} count={list.length}>
            {list.map((t) => <RowLink key={t.id} href={`/admin/beta/${t.id}`} title={t.name} sub={<><b>{progress([t])}%</b> {left(t)}</>} right={<span className="flex shrink-0 gap-1.5">{ticks(t).map((on, i) => <Tick key={i} on={on} small />)}</span>} />)}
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
