import { notFound } from "next/navigation";
import AgreeBar from "@/components/AgreeBar";
import { Screen, ScreenHead } from "@/components/Screen";
import { TipAnswer } from "@/components/TipAnswer";
import TipMap from "@/components/TipMap";
import { fmtDay } from "@/lib/dates";
import { units } from "@/lib/myUnits";
import { answerTotals, openedTip } from "@/lib/tipAnswers";
import { tipBack, tipDay, tipTitle } from "@/lib/tips";

export const dynamic = "force-dynamic";

/** One tip: what it says, how many riders agree, and the question whether it is right (Jesse, Dec 30). Never says whose it is. */
export default async function OneTip({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ back?: string }> }) {
  const t = await openedTip(Number((await params).id));
  if (!t) notFound();
  const u = await units(), back = tipBack((await searchParams).back);
  const place = t.place && u.say(t.place[0].toUpperCase() + t.place.slice(1).split(",").slice(0, 2).join(","));
  return (
    <>
      <ScreenHead back={back} title={tipTitle(t)} sub={[place, fmtDay(tipDay(t), { day: "numeric", month: "long", year: "numeric" })].filter(Boolean).join(", ")} />
      <Screen className="space-y-3.5 !pb-24">
        <TipMap lat={t.lat} lon={t.lon} />
        {t.note && <p className="text-[17px] leading-snug break-words whitespace-pre-line">{t.note}</p>}
        <AgreeBar totals={(await answerTotals()).get(t.id) ?? { agree: 0, total: 0 }} />
        {!t.mine && <TipAnswer id={t.id} answer={t.answer?.agrees ?? null} dispute={`/tips/${t.id}/dispute?back=${encodeURIComponent(back)}`} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {t.has_photo && <a href={`/api/tips/${t.id}/photo`} target="_blank" rel="noreferrer" className="block"><img src={`/api/tips/${t.id}/photo`} alt="Photo with the tip" className="max-h-64 w-full rounded-xl bg-line object-cover" /></a>}
      </Screen>
    </>
  );
}
