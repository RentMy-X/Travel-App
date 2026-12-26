"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { nudge } from "./Nudge";
import { TownsProgress } from "./ProgressBar";
import { Busy } from "./Spinner";
import FixedQuestion from "./FixedQuestion";
import type { FixAsk, FixChoice } from "@/lib/fixedDays";
import type { Progress } from "@/lib/progress";
import { postProgress, whyFailed } from "@/lib/progressClient";

type Props = { tripId: number; head?: string; title: string; sub: string; after?: string; reveal?: boolean; back?: boolean; pin?: { stayId: number; place: string; days: string } };
type Ask = { ask: FixAsk; plan: unknown; sig: string };

/**
 * The question "New towns?" with its two answers. `pin`: the destination, with a tick to keep it on its days. `reveal` scrolls to it when it has just come up on a long page.
 * `back`: the question is whether the way back passes a town again. Each question starts afresh: the box must never keep
 * the progress of the one before it (Jesse, Dec 26: a question without buttons).
 */
export default function NewTowns(p: Props) {
  return <Question key={`${p.back}:${p.title}`} {...p} />;
}

function Question({ tripId, head, title, sub, after, reveal = false, back = false, pin }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<"yes" | "keep" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [pinned, setPinned] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(later.current), []);
  useEffect(() => { if (reveal) box.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [reveal]);

  const answer = async (keep: boolean, fix?: FixChoice) => {
    if (busy) return;
    setBusy(keep ? "keep" : "yes"); setError(null); setProgress(null);
    try {
      const { ok, j } = await postProgress(`/api/trips/${tripId}/towns`, { keep, back, ...(pinned && pin && !fix ? { pin: pin.stayId } : {}), ...(fix && ask ? { fix, plan: ask.plan, sig: ask.sig } : {}) }, setProgress, !!fix);
      if (!ok) throw new Error(j.error ?? "The towns along your route could not be looked up.");
      if (j.ask) { setAsk(j as unknown as Ask); setBusy(null); return; }
      // New towns are best seen in the list of days.
      if (j.was) router.push(`/trips/${tripId}?was=${j.was}`);
      router.refresh();
      nudge();
      // Answered, so this box goes away. If the page still asks the same after a while, the buttons come back.
      later.current = setTimeout(() => setBusy(null), 15_000);
    } catch (e) {
      setAsk(null);
      setError(whyFailed(e, "The towns along your route could not be looked up.", !keep));
      setBusy(null);
    }
  };

  const working = busy === "yes";
  if (ask && !busy) return <div ref={box}><FixedQuestion ask={ask.ask} pick={(k) => answer(false, k)} keep={back ? "Keep it that way" : "Keep my towns"} onKeep={() => { setAsk(null); answer(true); }} /></div>;
  return (
    <div ref={box} className="space-y-3.5">
      <div>
        {head && !working && <p className="text-sm font-semibold text-sea-dark">{head}</p>}
        <h2 className="mt-0.5 mb-1 text-2xl leading-tight font-bold">{working ? (back ? "Planning your way home" : "Choosing new towns") : title}</h2>
        <p className="leading-snug">{working ? (ask ? "" : "This can take a couple of minutes.") : sub}</p>
      </div>
      {working ? (ask ? <p className="muted text-sm"><Busy>Saving…</Busy></p> : <TownsProgress p={progress} />)
        : busy === "keep" ? <p className="muted text-sm"><Busy>Saving…</Busy></p> : (
        <div className="space-y-2.5">
          {pin && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 leading-snug">
              <input type="checkbox" className="size-5 shrink-0 accent-sea" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
              <span>I have to be in {pin.place} on {pin.days}</span>
            </label>
          )}
          <button type="button" className="btn w-full" onClick={() => answer(false)}>{back ? "No, take the normal route home" : "New towns"}</button>
          <button type="button" className="btn-ghost w-full" onClick={() => answer(true)}>{back ? "Yes, keep it that way" : "Keep my towns"}</button>
        </div>
      )}
      {error && <p className="font-semibold text-alert">{error}</p>}
      {after && !working && <p className="text-[15px] leading-snug text-muted">{after}</p>}
    </div>
  );
}
