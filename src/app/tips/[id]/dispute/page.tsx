import { notFound, redirect } from "next/navigation";
import { Screen, ScreenHead } from "@/components/Screen";
import { DisputeForm } from "@/components/TipAnswer";
import { units } from "@/lib/myUnits";
import { openedTip } from "@/lib/tipAnswers";
import { tipBack, tipTitle } from "@/lib/tips";

export const dynamic = "force-dynamic";

/** Why the rider disputes a tip. */
export default async function Dispute({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ back?: string }> }) {
  const t = await openedTip(Number((await params).id));
  if (!t) notFound();
  const u = await units(), back = `/tips/${t.id}?back=${encodeURIComponent(tipBack((await searchParams).back))}`;
  if (t.mine) redirect(back);
  const place = t.place && u.say(t.place[0].toUpperCase() + t.place.slice(1).split(",")[0]);
  return (
    <>
      <ScreenHead back={back} title="What is wrong?" sub={[tipTitle(t), place].filter(Boolean).join(", ")} />
      <Screen><DisputeForm id={t.id} back={back} start={t.answer?.reason ? { reason: t.answer.reason, note: t.answer.note } : null} /></Screen>
    </>
  );
}
