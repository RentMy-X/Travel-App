import { Screen, ScreenHead } from "@/components/Screen";
import TipsWaiting, { TipRow } from "@/components/TipRows";
import { fmtDay, today } from "@/lib/dates";
import { answerTotals } from "@/lib/tipAnswers";
import { myQuestions } from "@/lib/tipQuestions";
import { agreeText, blocks, replaced, tipDay, type Tip } from "@/lib/tips";
import { loadTips } from "@/lib/tipsDb";
import { units } from "@/lib/myUnits";

export const dynamic = "force-dynamic";

/** Every tip the rider added, newest first. */
export default async function Tips() {
  const u = await units();
  const tips = await loadTips(), answers = await answerTotals();
  const list = tips.filter((t) => t.type && t.mine);
  const asked = new Set((await myQuestions()).map((t) => t.id));
  const tag = (t: Tip) => (asked.has(Number(t.id)) ? "Question for you" : replaced(t, tips) ? "In use again" : t.fuel_status === "nofuel" && !blocks(t, today(), tips) ? "Over a week old" : t.status === "new" ? "Waits for a check" : t.status === "rejected" ? "Only for you" : undefined);
  return (
    <>
      <ScreenHead back="/settings" title="Your tips" />
      <Screen className="space-y-4 !pb-24">
        <TipsWaiting all />
        {list.some((t) => t.status !== "approved") && <p className="text-[15px] leading-snug text-muted">You always see your own tips. Other riders see them, without your name, once an admin has checked them.</p>}
        {!list.length && <p>No tips yet. Tap Add a tip when you find something other riders should know: a closed fuel stop, a bad road, good coffee. You see it again on every day that passes that spot.</p>}
        <div>{list.map((t) => <TipRow key={t.id} tip={t} href={asked.has(Number(t.id)) ? `/tips/${t.id}/question` : undefined} tag={tag(t)} sub={[t.place && u.say(t.place[0].toUpperCase() + t.place.slice(1).split(",").slice(0, 2).join(",")), fmtDay(tipDay(t), { day: "numeric", month: "short", year: "numeric" }), answers.has(Number(t.id)) && agreeText(answers.get(Number(t.id))!)].filter(Boolean).join(". ")} />)}</div>
      </Screen>
    </>
  );
}
