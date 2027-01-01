import { headers } from "next/headers";
import { notFound } from "next/navigation";
import Icon from "@/components/Icon";
import { RowBody, Screen, ScreenHead } from "@/components/Screen";
import Tick from "@/components/Tick";
import { BETA, finished, testers, ticks, type Tester } from "@/lib/beta";
import { answerText, FORMS, type FormId } from "@/lib/betaForms";
import { today } from "@/lib/dates";
import { mailto } from "@/lib/mailto";
import { reach } from "@/lib/signups";

/** What to say in the reminder, or null when there is nothing to remind this rider of. */
function reminder(t: Tester, url: string): string | null {
  if (!t.offer || finished(t) || today() > BETA.end) return null;
  const todo = [
    !t.planned && "plan a trip with dates",
    t.ridden < BETA.days && (t.ridden ? "ride one more day with the app" : "ride two days with the app"),
    !t.feedback.last && (today() >= BETA.lastOpens ? "fill in the last questionnaire, about 3 minutes" : t.ridden < BETA.days && "fill in the last questionnaire, which opens on 15 February"),
  ].filter(Boolean) as string[];
  if (!todo.length) return null;
  return `Hi ${t.name.split(/\s+/)[0]}, thanks for testing my trip planner. For your 6 free months, please still do this by 28 February:\n${todo.map((x) => `- ${x}`).join("\n")}\n${t.ridden < BETA.days ? "Already ridden? Open My Trips in the app and answer \"Did you ride?\".\n" : ""}${url}`;
}

/** One tester: the three ticks and the answers, for an admin. No trips, towns or dates. */
export default async function TesterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = (await testers())?.find((x) => String(x.id) === id);
  if (!t) notFound();
  const h = await headers(), text = reminder(t, `https://${h.get("x-forwarded-host") ?? h.get("host")}`), to = text ? await reach(t.id) : null, phone = to?.phone, email = to?.email;
  const [planned, ridden, feedback] = ticks(t);
  const opened = !t.ridden ? undefined : t.opened >= t.ridden ? `Opened the route in the app on ${t.ridden === 1 ? "that day" : t.ridden === 2 ? "both days" : "all days"}` : t.opened ? `Opened the route in the app on ${t.opened} of ${t.ridden} days` : "Didn't open the route in the app on the day itself";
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
        {(Object.keys(FORMS) as FormId[]).map((f) => t.feedback[f] && (
          <section key={f}>
            <h2 className="h2 mb-2">{FORMS[f].name}</h2>
            <dl>{t.feedback[f].map((a) => <div key={a.k} className="border-t border-line py-3"><dt className="text-[15px] leading-snug text-muted">{a.q}</dt><dd className="text-[17px] leading-snug font-semibold break-words whitespace-pre-line">{answerText(a.a)}</dd></div>)}</dl>
          </section>
        ))}
        <p className="text-[15px] leading-snug text-muted">{t.offer && "The app only knows that somebody rode because they said so. "}You see no trips, towns or dates here.</p>
      </Screen>
    </>
  );
}
