import { notFound } from "next/navigation";
import OpenList from "@/components/OpenList";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import Tick from "@/components/Tick";
import { BETA, counts, finished, progress, stages, testers, ticks, type Tester } from "@/lib/beta";
import { FORMS, RIDE_FORM, type FormId } from "@/lib/betaForms";
import { PLACES } from "@/lib/offer";
import { listPeople, offerFull } from "@/lib/signups";

const left = (t: Tester) => finished(t) ? "6 months free" : !t.planned ? "No trip planned yet" : t.ridden < BETA.days ? `${t.ridden} of ${BETA.days} days ridden` : "Last questionnaire to go";

const Count = ({ name, n, full = false, places = false }: { name: string; n: number; full?: boolean; places?: boolean }) => (
  <div className="flex items-center justify-between gap-3 border-t border-line py-2.5 text-[17px] leading-snug"><dt>{name}{full && <span className="tag ml-2">Full</span>}</dt><dd className="font-bold">{places && n <= PLACES ? `${n} of ${PLACES}` : n}</dd></div>
);
const List = ({ id, title, list }: { id: string; title: string; list: Tester[] }) => list.length > 0 && (
  <OpenList id={id} title={title} count={list.length}>
    {list.map((t) => t.offer
      ? <RowLink key={t.id} href={`/admin/beta/${t.id}`} title={t.name} sub={<><b>{progress([t])}%</b> {left(t)}</>} right={<span className="flex shrink-0 gap-1.5">{ticks(t).map((on, i) => <Tick key={i} on={on} small />)}</span>} />
      : <RowLink key={t.id} href={`/admin/beta/${t.id}`} title={t.name} sub={t.feedback.last ? "Questionnaire answered" : "No questionnaire yet"} />)}
  </OpenList>
);

/** Group 1 can earn the 6 free months, Group 2 joined after they were full (Jesse, Dec 31): names for admins only. How far the beta test is, and who has finished it. The three ticks per tester, and nothing about their trips (Jesse, Dec 28). */
export default async function BetaTesters() {
  const all = await testers();
  if (!all) notFound(); // not an admin, or not in the database yet: db/0042_ride_feedback.sql
  const one = all.filter((t) => t.offer), two = all.filter((t) => !t.offer), full = await offerFull();
  const where = new Map((await listPeople())?.map((p) => [p.who, p.country]));
  const lives = (list: Tester[], part: "za" | "other" | null) => list.filter((t) => { const c = where.get(`r${t.id}`); return (c ? (c === "ZA" ? "za" : "other") : null) === part; }).length;
  const forms = (Object.keys(FORMS) as FormId[]).map((f) => [f, all.filter((t) => t.feedback[f]).length] as const);
  const rides = all.reduce((n, t) => n + t.said.filter(counts).length, 0);
  return (
    <>
      <ScreenHead back="/admin" title="Beta test" sub="Trip planned, two days ridden, feedback given" />
      <Screen className="space-y-6 !pb-16">
        <section>
          <h2 className="h2">Group 1</h2>
          <p className="mb-2 text-[15px] leading-snug text-muted">Can earn the 6 free months</p>
          <dl>
            <Count name="South Africa" n={lives(one, "za")} full={full.za} places />
            <Count name="Other countries" n={lives(one, "other")} full={full.other} places />
            {lives(one, null) > 0 && <Count name="Country not known" n={lives(one, null)} />}
          </dl>
          <List id="beta-Finished" title="Finished" list={one.filter(finished)} />
          <List id="beta-Still busy" title="Still busy" list={one.filter((t) => !finished(t))} />
        </section>
        <section>
          <h2 className="h2">Group 2</h2>
          <p className="mb-2 text-[15px] leading-snug text-muted">Joined later, without the free months</p>
          <dl>
            <Count name="South Africa" n={lives(two, "za")} />
            <Count name="Other countries" n={lives(two, "other")} />
            {lives(two, null) > 0 && <Count name="Country not known" n={lives(two, null)} />}
          </dl>
          <List id="beta-two" title="All riders" list={two} />
        </section>
        {!one.length ? null : (
          <section>
            <h2 className="h2 mb-3">Progress of Group 1</h2>
            <p className="flex items-baseline gap-2.5"><b className="text-[40px] leading-none tracking-tight">{progress(one)}%</b><span className="text-[17px] leading-snug">of the beta test is done</span></p>
            <div aria-hidden className="mt-3 h-2.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-[#15803d]" style={{ width: `${progress(one)}%` }} /></div>
            <dl className="mt-4">{stages(one).map(([name, n]) => <div key={name} className="flex justify-between gap-3 border-t border-line py-2 text-[17px] leading-snug"><dt>{name}</dt><dd className="font-bold">{n}</dd></div>)}
              <div className="flex justify-between gap-3 border-t border-line py-2 text-[17px] leading-snug text-muted"><dt>Riders in Group 1</dt><dd className="font-bold">{one.length}</dd></div>
            </dl>
            <p className="text-[15px] leading-snug text-muted">Three steps per tester. One of the two riding days counts as half a step.</p>
          </section>
        )}
        <section>
          <h2 className="h2 mb-2">All answers together</h2>
          <RowLink href="/admin/beta/answers/ride" title={RIDE_FORM.name} sub={rides ? `${rides} riding ${rides === 1 ? "day" : "days"} with feedback` : "No answers yet"} />
          {forms.map(([f, n]) => <RowLink key={f} href={`/admin/beta/answers/${f}`} title={FORMS[f].name} sub={n ? `${n} ${n === 1 ? "rider" : "riders"} answered` : "No answers yet"} />)}
        </section>
      </Screen>
    </>
  );
}
