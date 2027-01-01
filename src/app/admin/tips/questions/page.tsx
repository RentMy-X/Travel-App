import { notFound } from "next/navigation";
import { Screen, ScreenHead } from "@/components/Screen";
import TipTalk from "@/components/TipTalk";
import { admin, listRiders } from "@/lib/riders";
import { allTalks, unanswered } from "@/lib/tipQuestions";

/** The record of everything admins asked about tips and what riders answered (Jesse, Jan 1 2027). */
export default async function Questions() {
  if (!(await admin())) notFound();
  const talks = await allTalks(), names = new Map(talks.length ? (await listRiders()).map((r) => [r.id, r.name]) : []);
  return (
    <>
      <ScreenHead back="/admin/tips" title="Questions and answers" sub="About tips, the newest first" />
      <Screen className="space-y-6 !pb-16">
        {!talks.length && <p>Nobody was asked about a tip yet.</p>}
        {talks.map((t) => (
          <section key={t.key}>
            <h2 className="h2 break-words">{t.about}</h2>
            <p className="mb-2 text-[15px] text-muted">Added by {names.get(t.rider) ?? "a rider"}. {t.status === "approved" ? "Approved" : t.status === "rejected" ? "Not shared" : t.status === "deleted" ? "Deleted by the rider" : unanswered(t.messages) ? "Waits for the rider's answer" : "Waits for your check"}.</p>
            <TipTalk messages={t.messages} names />
          </section>
        ))}
      </Screen>
    </>
  );
}
