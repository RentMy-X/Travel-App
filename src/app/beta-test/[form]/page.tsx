import Link from "next/link";
import { notFound } from "next/navigation";
import Questionnaire from "@/components/Questionnaire";
import { Screen, ScreenHead } from "@/components/Screen";
import { finished, myTest, openForm } from "@/lib/beta";
import { FORMS, isForm } from "@/lib/betaForms";

export default async function Feedback({ params }: { params: Promise<{ form: string }> }) {
  const { form } = await params, t = await myTest();
  if (!t || !isForm(form)) notFound();
  const f = FORMS[form], sent = !!t.feedback[form], open = openForm(t) === form;
  if (open && !sent) return <Questionnaire form={form} title={f.title} questions={f.questions} later={form === "first"} back={t.offer ? "/beta-test" : "/"} />;
  return (
    <>
      <ScreenHead back={t.offer ? "/beta-test" : "/"} title={f.title} />
      <Screen className="space-y-5 !pb-24">
        {sent ? <p className="text-[17px] leading-snug">Thank you, your feedback was sent.{finished(t) ? " You have done everything: your first 6 months are free, from the day the app officially opens." : ""}</p>
          : <p className="text-[17px] leading-snug">This questionnaire isn&apos;t open.</p>}
        <Link href={t.offer ? "/beta-test" : "/"} className="btn w-full">{t.offer ? "See what is done" : "My Trips"}</Link>
      </Screen>
    </>
  );
}
