import Link from "next/link";
import { redirect } from "next/navigation";
import AnswerForm from "@/components/AnswerForm";
import { Screen, ScreenHead } from "@/components/Screen";
import TipTalk from "@/components/TipTalk";
import { units } from "@/lib/myUnits";
import { myQuestions, myTalk, unanswered } from "@/lib/tipQuestions";
import { tipTitle } from "@/lib/tips";

export const dynamic = "force-dynamic";

/** An admin's question about the rider's own tip, and the answer to it (Jesse, Jan 1 2027). Afterwards: what was said. */
export default async function Question({ params }: { params: Promise<{ id: string }> }) {
  const talk = await myTalk(Number((await params).id));
  if (!talk) redirect("/"); // also when the rider deletes the tip from here
  const { tip, messages } = talk, u = await units();
  const place = tip.place && u.say(tip.place[0].toUpperCase() + tip.place.slice(1).split(",")[0]);
  const open = tip.status === "new" && unanswered(messages), since = messages.findLastIndex((m) => !m.admin) + 1;
  const next = open ? undefined : (await myQuestions())[0];
  return (
    <>
      <ScreenHead back="/" title="A question about your tip" sub={[tipTitle(tip), place].filter(Boolean).join(", ")} />
      <Screen className="space-y-3.5">
        {open ? (
          <>
            <span data-full hidden />
            {messages.slice(since).map((m) => (
              <div key={m.id} className="rounded-[18px] bg-sand px-4 py-3">
                <p className="text-[15px] text-muted">Question from an admin, {m.when}</p>
                <p className="mt-0.5 text-[17px] leading-snug font-semibold break-words whitespace-pre-line">{m.text}</p>
              </div>
            ))}
            <AnswerForm tip={tip} />
          </>
        ) : (
          <>
            <h2 className="h2">{tip.status === "approved" ? "Your tip is approved" : tip.status === "rejected" ? "Your tip stays with you" : "Your answer was sent"}</h2>
            <p className="leading-snug">{tip.status === "approved" ? "Other riders can see it." : tip.status === "rejected" ? "It isn't shared with other riders." : "An admin will look at your tip again."}</p>
            <TipTalk messages={messages} />
            <Link href={next ? `/tips/${next.id}/question` : "/"} className="btn w-full">{next ? "Next question" : "To My Trips"}</Link>
          </>
        )}
      </Screen>
    </>
  );
}
