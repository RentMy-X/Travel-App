import Link from "next/link";
import { notFound } from "next/navigation";
import { SignupsSeen } from "@/components/NewSignups";
import OpenList from "@/components/OpenList";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { fmtDay } from "@/lib/dates";
import { LEFT } from "@/lib/left";
import { formLink, listSignups, twins, type Signup, type State } from "@/lib/signups";

const GROUPS: [State, string][] = [["new", "New"], ["listed", "Waiting List"], ["waiting", "On hold"], ["invited", "Invited"], ["joined", "Joined"], ["left", LEFT], ["declined", "Declined"]];
/** Bike and town, from the answers. */
const about = (s: Signup) => [/motorcycle do you ride/i, /where do you live/i].map((q) => s.answers.find(([x]) => q.test(x))?.[1]).filter(Boolean).join(", ") || `Signed up ${fmtDay(s.sent)}`;

/** Riders who filled in the Google Form for the beta test. */
export default async function Signups() {
  if (!(await isAdmin())) notFound();
  const all = await listSignups(), link = await formLink();
  if (!all || !link) notFound(); // not in the database yet: db/0032_signups.sql
  return (
    <>
      <ScreenHead back="/admin" title="Sign-ups" sub="Riders who want to join the test" />
      <SignupsSeen ids={all.map((s) => s.id)} />
      <Screen className="space-y-6 !pb-16">
        {!link.seen && <section className="rounded-2xl bg-sand p-4">
          <h2 className="text-[17px] font-bold">The Google Form isn&apos;t connected</h2>
          <p className="mt-1 mb-3 text-[15px] leading-snug">Connect it once, and every sign-up appears here by itself.</p>
          <Link href="/admin/signups/connect" className="btn w-full">Connect the form</Link>
        </section>}
        {link.late && <p role="alert" className="rounded-xl bg-sun-light px-3.5 py-2.5 leading-snug font-semibold">The form hasn&apos;t reported for more than a day. New sign-ups may be missing. Connect it again below.</p>}
        {link.seen && !all.length && <p>Nobody has signed up yet.</p>}
        <section>{GROUPS.map(([state, title]) => {
          const list = all.filter((s) => s.state === state);
          return list.length > 0 && <OpenList key={state} id={`signups-${state}`} title={title} count={list.length} open={state === "new"}>
            {list.map((s) => <RowLink key={s.id} href={`/admin/signups/${s.id}`} icon="user" title={s.name} sub={<>{about(s)}{twins(s, all).length > 0 && <span className="block font-semibold text-ink">Possibly signed up twice</span>}</>} />)}
          </OpenList>;
        })}</section>
        {link.seen && <p className="text-[15px] leading-snug text-muted">The form last reported on {fmtDay(link.seen.slice(0, 10))} at {link.seen.slice(11)}. <Link href="/admin/signups/connect" className="lnk">Connect it again</Link></p>}
      </Screen>
    </>
  );
}
