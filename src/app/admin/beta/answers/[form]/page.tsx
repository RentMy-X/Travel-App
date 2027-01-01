import { notFound } from "next/navigation";
import { Screen, ScreenHead } from "@/components/Screen";
import { counts, testers } from "@/lib/beta";
import { FORMS, isForm, RIDE_FORM } from "@/lib/betaForms";

/** All testers' answers to one questionnaire, or ("ride") to the questions about each riding day that counts: counted where they picked, one by one where they wrote. */
export default async function Answers({ params }: { params: Promise<{ form: string }> }) {
  const { form } = await params, all = await testers();
  if (!all || !(isForm(form) || form === "ride")) notFound();
  const ride = form === "ride", f = ride ? RIDE_FORM : FORMS[form];
  const sent = all.flatMap((t) => (ride ? t.said.filter(counts).map((d) => d.answers!) : t.feedback[form] ? [t.feedback[form]] : []).map((answers) => ({ name: t.name, answers })));
  return (
    <>
      <ScreenHead back="/admin/beta" title={f.name} sub={ride ? `${sent.length} riding ${sent.length === 1 ? "day" : "days"} with feedback` : `${sent.length} ${sent.length === 1 ? "rider" : "riders"} answered`} />
      <Screen className="space-y-6 !pb-16">
        {!sent.length && <p>No answers yet. These are the questions:</p>}
        {f.questions.map(({ k, q, kind, options = [] }) => {
          const given = sent.flatMap((t) => { const a = t.answers.find((x) => x.k === k)?.a; return a?.length ? [{ name: t.name, a }] : []; });
          // An option that was taken out of the questionnaire later still counts.
          const every = [...new Set([...options, ...(kind === "text" ? [] : given.flatMap((g) => g.a))])];
          return (
            <section key={k}>
              <h2 className="h2 mb-2">{q}</h2>
              {kind !== "text" ? every.map((o) => <p key={o} className="flex justify-between gap-3 border-t border-line py-2.5 text-[17px] leading-snug"><span>{o}</span><b>{given.filter((g) => [g.a].flat().includes(o)).length}</b></p>)
                : given.length ? given.map((g, i) => <p key={i} className="border-t border-line py-2.5 text-[17px] leading-snug break-words whitespace-pre-line"><span className="block text-[15px] text-muted">{g.name}</span>{g.a}</p>)
                  : <p className="border-t border-line py-2.5 text-muted">Nothing written</p>}
            </section>
          );
        })}
      </Screen>
    </>
  );
}
