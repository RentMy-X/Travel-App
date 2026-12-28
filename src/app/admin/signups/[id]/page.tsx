import { notFound } from "next/navigation";
import { Screen, ScreenHead } from "@/components/Screen";
import SignupAdmin from "@/components/SignupAdmin";
import { isAdmin } from "@/lib/admin";
import { fmtDay } from "@/lib/dates";
import { countryGuessed, listSignups, waNumber } from "@/lib/signups";

const SAYS = { new: "New", waiting: "Waiting", invited: "Invited, not joined yet", joined: "Joined", declined: "Declined" };

/** One rider's answers, and what to do with them. */
export default async function SignupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await isAdmin())) notFound();
  const s = (await listSignups())?.find((x) => String(x.id) === id);
  if (!s) notFound();
  return (
    <>
      <ScreenHead back="/admin/signups" title={s.name} sub={`${SAYS[s.state]}. Signed up ${fmtDay(s.sent)}`} />
      <Screen className="space-y-6 !pb-16">
        <dl>{s.answers.map(([q, a], i) => <div key={i} className="border-t border-line py-3"><dt className="text-[15px] leading-snug text-muted">{q}</dt><dd className="text-[17px] leading-snug font-semibold break-words">{a || "No answer"}</dd></div>)}</dl>
        <SignupAdmin id={s.id} name={s.name} state={s.state} rider={s.rider} phone={waNumber(s.phone)} guessed={countryGuessed(s.phone)} />
      </Screen>
    </>
  );
}
