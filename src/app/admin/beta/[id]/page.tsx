import { headers } from "next/headers";
import { notFound } from "next/navigation";
import Icon from "@/components/Icon";
import { RowBody, Screen, ScreenHead } from "@/components/Screen";
import TakeDayOff from "@/components/TakeDayOff";
import Tick from "@/components/Tick";
import { BETA, counts, dayName, finished, testers, ticks, until, type Tester } from "@/lib/beta";
import { answerText, FORMS, type Answer, type FormId } from "@/lib/betaForms";
import { today } from "@/lib/dates";
import { mailto } from "@/lib/mailto";
import { reach } from "@/lib/signups";

const Given = ({ list }: { list: Answer[] }) => <dl>{list.map((a) => <div key={a.k} className="border-t border-line py-3"><dt className="text-[15px] leading-snug text-muted">{a.q}</dt><dd className="text-[17px] leading-snug font-semibold break-words whitespace-pre-line">{answerText(a.a)}</dd></div>)}</dl>;

/** What to say in the reminder, or null when there is nothing to remind this rider of. */
function reminder(t: Tester, url: string): string | null {
  if (!t.offer || finished(t) || today() > BETA.end) return null;
  const todo = [
    !t.planned && "plan a trip with dates",
    t.ridden < BETA.days && (t.ridden ? "ride one more day with the app, and give short feedback on it" : "ride two days with the app, and give short feedback on each day"),
    !t.feedback.last && (today() >= BETA.lastOpens ? "fill in the last questionnaire, about 3 minutes" : t.ridden < BETA.days && "fill in the last questionnaire, which opens on 15 February"),
  ].filter(Boolean) as string[];
  if (!todo.length) return null;
  return `Hi ${t.name.split(/\s+/)[0]}, thanks for testing my trip planner. For your 6 free months, please still do this by 28 February:\n${todo.map((x) => `- ${x}`).join("\n")}\n${t.ridden < BETA.days ? "Already ridden? Open My Trips in the app and give your feedback within 3 days after the ride.\n" : ""}${url}`;
}

/** One tester: the three ticks, the riding days with their feedback and the other answers, for an admin. No trips or towns. */
export default async function TesterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = (await testers())?.find((x) => String(x.id) === id);
  if (!t) notFound();
  const h = await headers(), text = reminder(t, `https://${h.get("x-forwarded-host") ?? h.get("host")}`), to = text ? await reach(t.id) : null, phone = to?.phone, email = to?.email;
  const [planned, ridden, feedback] = ticks(t);
  const good = t.said.filter(counts), n = good.filter((d) => d.opened).length, k = good.length;
  const opened = !k ? undefined : n === k ? `Opened the route in the app on ${k === 1 ? "that day" : k === 2 ? "both days" : "all days"}` : n ? `Opened the route in the app on ${n} of ${k} days` : "Didn't open the route in the app on the day itself";
  const row = (n: number, on: boolean, title: string, sub?: string) => <div className="row active:!bg-transparent"><RowBody icon={<Tick on={on} n={n} />} title={title} sub={sub} right={<span />} /></div>;
  return (
    <>
      <ScreenHead back="/admin/beta" title={t.name} sub={t.offer ? "Group 1: can earn the 6 free months" : "Group 2: without the free months"} />
      <Screen className="space-y-6 !pb-16">
        {!t.offer && <p className="leading-snug">{FORMS.last.name}: {feedback ? "answered" : today() < BETA.lastOpens ? "the questionnaire opens on 15 February" : "not answered yet"}</p>}
        {t.offer && <section>
          {row(1, planned, "Trip planned", planned ? undefined : "Not yet")}
          {row(2, ridden, "Two days ridden", [!ridden && `${t.ridden} of ${BETA.days} days`, opened].filter(Boolean).join(". "))}
          {row(3, feedback, "Feedback", feedback ? undefined : `Last questionnaire ${today() < BETA.lastOpens ? "opens on 15 February" : "not answered yet"}`)}
        </section>}
        {text && (
          <section className="space-y-2.5">
            {email
              ? <a href={mailto(email, "Your 6 free months of the motorcycle trip planner", text)} className="btn w-full"><Icon name="send" size={20} />Remind by email</a>
              : <a href={`https://wa.me/${phone ?? ""}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="btn w-full"><Icon name="nav" size={20} />Remind with WhatsApp</a>}
            <p className="text-[15px] leading-snug text-muted">Opens {email ? "your email app" : "WhatsApp"} with a message ready. You {phone || email ? "" : "choose the person and "}send it yourself.</p>
          </section>
        )}
        {t.offer && t.said.map((d) => d.rode && (
          <section key={d.day}>
            <h2 className="h2">{dayName(d.day)}</h2>
            <p className="mb-2 text-[15px] leading-snug text-muted">{d.opened ? "Opened" : "Didn't open"} the route in the app that day</p>
            {d.answers ? <><Given list={d.answers} /><TakeDayOff who={t.id} day={d.day} off={d.off} until={d.offOn && dayName(until(d.day, d.offOn))} /></>
              : <p className="border-t border-line py-3 leading-snug">{until(d.day) < today() ? "No feedback, so this day doesn't count" : `No feedback yet. The rider has until ${dayName(until(d.day))}.`}</p>}
          </section>
        ))}
        {(Object.keys(FORMS) as FormId[]).map((f) => t.feedback[f] && (
          <section key={f}>
            <h2 className="h2 mb-2">{FORMS[f].name}</h2>
            <Given list={t.feedback[f]} />
          </section>
        ))}
        <p className="text-[15px] leading-snug text-muted">{t.offer && "The app only knows that somebody rode because they said so. "}You see no trips or towns here.</p>
      </Screen>
    </>
  );
}
