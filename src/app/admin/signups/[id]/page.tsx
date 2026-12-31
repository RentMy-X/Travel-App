import Link from "next/link";
import { notFound } from "next/navigation";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import SignupAdmin from "@/components/SignupAdmin";
import { isAdmin } from "@/lib/admin";
import { fmtDay } from "@/lib/dates";
import { country } from "@/lib/country";
import { LEFT } from "@/lib/left";
import { countryGuessed, emailOf, listPeople, listSignups, twins, waNumber, wantsEmail } from "@/lib/signups";

const SAYS = { new: "New", listed: "On the Waiting List", waiting: "On hold", invited: "Invited, not joined yet", joined: "Joined", left: LEFT, declined: "Declined" };

/** One rider's answers, and what to do with them. */
export default async function SignupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await isAdmin())) notFound();
  const all = (await listSignups()) ?? [], s = all.find((x) => String(x.id) === id);
  if (!s) notFound();
  const lives = (await listPeople())?.find((p) => p.who === (s.rider ? `r${s.rider}` : `s${s.id}`));
  return (
    <>
      <ScreenHead back="/admin/signups" title={s.name} sub={`${SAYS[s.state]}. Signed up ${fmtDay(s.sent)}`} />
      <Screen className="space-y-6 !pb-16">
        {twins(s, all).map(({ other, differs }) => (
          <section key={other.id} className="rounded-2xl bg-sand p-4">
            <h2 className="text-[17px] font-bold">Possibly signed up twice</h2>
            {differs.map((d) => <p key={d.q} className="mt-1.5 text-[15px] leading-snug break-words">{d.q}<br /><b>{d.here || "No answer"}</b> here, <b>{d.there || "no answer"}</b> in the other one</p>)}
            {!differs.length && <p className="mt-1.5 text-[15px] leading-snug">All answers are the same.</p>}
            <Link href={`/admin/signups/${other.id}`} className="lnk mt-1.5">See the other one: {SAYS[other.state]}, {fmtDay(other.sent)}</Link>
          </section>
        ))}
        <dl>{s.answers.map(([q, a], i) => <div key={i} className="border-t border-line py-3"><dt className="text-[15px] leading-snug text-muted">{q}</dt><dd className="text-[17px] leading-snug font-semibold break-words">{a || "No answer"}</dd></div>)}</dl>
        {lives && <RowLink href={`/admin/where/${lives.who}`} icon="globe" title="Country" sub={country(lives.country)?.name ?? "Not known"} />}
        {(s.state === "joined" || s.state === "left") && <RowLink href={`/admin/rider/${s.rider}`} icon="user" title="Rider's page" sub={s.state === "left" ? "Put them back in the beta test" : "Remove them from the beta test, or block the login"} />}
        <SignupAdmin id={s.id} name={s.name} state={s.state} rider={s.rider} phone={waNumber(s.phone)} guessed={countryGuessed(s.phone)} email={emailOf(s.answers)} byEmail={wantsEmail(s.answers)} />
      </Screen>
    </>
  );
}
