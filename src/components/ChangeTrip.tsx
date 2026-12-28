"use client";

import { useRouter } from "@/lib/useGo";
import { useRef, useState } from "react";
import { fmtRange } from "@/lib/dates";
import { nudge } from "./Nudge";
import { TownsProgress } from "./ProgressBar";
import { Busy } from "./Spinner";
import FixedQuestion from "./FixedQuestion";
import type { FixAsk, FixChoice } from "@/lib/fixedDays";
import type { Progress } from "@/lib/progress";
import type { RoadLike } from "@/lib/types";
import { postProgress, whyFailed } from "@/lib/progressClient";

type Range = { start: string; end: string };
type Ask = { ask: { days: number; later: Range; earlier: Range | null }; plan: unknown; sig: string };
type AskFix = { fixAsk: FixAsk; plan: unknown; sig: string };
export type TripChange = { bike: number } | { pace: "leisurely" | "longer" } | { pace: "own"; own: number } | { day: number; own: number | null } | { road: RoadLike } | { scenic: false };

/**
 * Saves another bike, pace or kind of road. When that needs new towns, the app plans them by itself; the rider is only asked where extra days go.
 * `form` shows until it is saving. `onDone`: saved, and the towns stayed (`few`: too few towns were found for new ones).
 */
export default function ChangeTrip({ tripId, change, busyText, undo, onDone, onUndo, children }: {
  tripId: number; change: TripChange | null; busyText: string; undo: string;
  onDone: (few: boolean) => void; onUndo: () => void; children: (save: () => void) => React.ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [askFix, setAskFix] = useState<AskFix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const running = useRef(false);

  const send = async (grow?: "later" | "earlier", fix?: FixChoice) => {
    if (running.current || !change) return;
    running.current = true;
    setBusy(true); setError(null); setProgress(null);
    try {
      const { ok, j } = await postProgress(`/api/trips/${tripId}/change`, { ...change, ...(grow && ask ? { grow, plan: ask.plan, sig: ask.sig } : {}), ...(fix && askFix ? { fix, plan: askFix.plan, sig: askFix.sig } : {}) }, setProgress, !!(grow || fix));
      if (!ok) throw new Error(j.error ?? "");
      if (j.ask) setAsk(j as unknown as Ask);
      else if (j.fixAsk) setAskFix(j as unknown as AskFix);
      else {
        setAsk(null); setAskFix(null);
        // New days are best seen in the list of days.
        if (j.was) router.push(`/trips/${tripId}?was=${j.was}&by=${"bike" in change ? "bike" : "road" in change ? "road" : "day" in change ? "day" : "scenic" in change ? "direct" : "pace"}`);
        else onDone(!!j.few);
        router.refresh();
        nudge();
      }
    } catch (e) {
      const lost = !(e instanceof Error) || e.name === "TimeoutError" || e.name === "AbortError" || e instanceof TypeError || !e.message;
      setError(lost ? `${whyFailed(e, "No answer came back.")} Reload the page to see whether the change was saved.` : e.message);
      setAsk(null); setAskFix(null);
    }
    setBusy(false);
    running.current = false;
  };

  if (busy) return ask || askFix || !progress ? <p className="muted"><Busy>{ask || askFix ? "Saving…" : busyText}</Busy></p>
    : <div className="space-y-2.5"><p>{busyText.replace("…", ".")}</p><TownsProgress p={progress} /></div>;
  if (askFix) return <FixedQuestion ask={askFix.fixAsk} pick={(k) => send(undefined, k)} keep={undo} onKeep={() => { setAskFix(null); onUndo(); }} />;
  if (ask) {
    const { days, later, earlier } = ask.ask;
    return (
      <div className="space-y-3">
        <div>
          <h3 className="text-xl leading-tight font-bold">The trip needs {days} more day{days === 1 ? "" : "s"}</h3>
          <p className="mt-1 leading-snug">{change && "road" in change ? "These roads take longer to ride." : change && "day" in change ? "The shorter day adds a night on the way." : "Shorter days mean more nights on the way."} {earlier ? "Do you want to end later or leave earlier?" : "The trip will end later."}</p>
        </div>
        <button type="button" className="btn w-full" onClick={() => send("later")}>End later: {fmtRange(later.start, later.end)}</button>
        {earlier && <button type="button" className="btn-ghost w-full" onClick={() => send("earlier")}>Leave earlier: {fmtRange(earlier.start, earlier.end)}</button>}
        <button type="button" className="lnk" onClick={() => { setAsk(null); onUndo(); }}>{undo}</button>
      </div>
    );
  }
  return <>{children(() => send())}{error && <p className="font-semibold text-alert">{error}</p>}</>;
}
