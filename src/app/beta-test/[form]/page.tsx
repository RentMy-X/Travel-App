import Link from "next/link";
import { notFound } from "next/navigation";
import FeedbackForm from "@/components/FeedbackForm";
import { Screen, ScreenHead } from "@/components/Screen";
import { finished, myTest, openForm } from "@/lib/beta";
import { FORMS, isForm } from "@/lib/betaForms";

export default async function Feedback({ params }: { params: Promise<{ form: string }> }) {
  const { form } = await params, t = await myTest();
  if (!t || !isForm(form)) notFound();
  const f = FORMS[form], sent = !!t.feedback[form], open = openForm(t) === form;
  return (
    <>
      <ScreenHead back="/beta-test" title={f.title} sub={sent || !open ? undefined : f.sub} />
      <Screen className="space-y-5 !pb-24">
        {sent ? <p className="text-[17px] leading-snug">Thank you, your feedback was sent.{finished(t) ? " You have done everything: your first 6 months are free, from the day the app officially opens." : ""}</p>
          : open ? <FeedbackForm form={form} questions={f.questions} later={form === "first"} />
            : <p className="text-[17px] leading-snug">This questionnaire isn&apos;t open.</p>}
        {(sent || !open) && <Link href="/beta-test" className="btn w-full">See what is done</Link>}
      </Screen>
    </>
  );
}
