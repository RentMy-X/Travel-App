"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { nudge } from "./Nudge";
import { TownsProgress } from "./ProgressBar";
import { Busy } from "./Spinner";
import type { Progress } from "@/lib/progress";
import { postProgress, whyFailed } from "@/lib/progressClient";

/** The two answers to "Suggest new towns?". `reveal` scrolls to them when the question has just come up on a long page. */
export default function NewTowns({ tripId, reveal = false }: { tripId: number; reveal?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"yes" | "keep" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (reveal) box.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [reveal]);

  const answer = async (keep: boolean) => {
    if (busy) return;
    setBusy(keep ? "keep" : "yes"); setError(null); setProgress(null);
    try {
      const { ok, j } = await postProgress(`/api/trips/${tripId}/towns`, { keep }, setProgress);
      if (!ok) throw new Error(j.error ?? "The towns along your route could not be looked up.");
      // New towns are best seen in the list of days.
      if (j.was) router.push(`/trips/${tripId}?was=${j.was}`);
      router.refresh();
      nudge();
    } catch (e) {
      setError(whyFailed(e, "The towns along your route could not be looked up.", !keep));
      setBusy(null);
    }
  };

  return (
    <div ref={box} className="space-y-2.5">
      {busy === "yes" ? <div className="space-y-2.5"><p>This can take a couple of minutes.</p><TownsProgress p={progress} /></div>
        : busy === "keep" ? <p className="muted text-sm"><Busy>Saving…</Busy></p> : (
        <>
          <button type="button" className="btn w-full" onClick={() => answer(false)}>Yes, suggest new towns</button>
          <button type="button" className="btn-ghost w-full" onClick={() => answer(true)}>Keep my towns</button>
        </>
      )}
      {error && <p className="font-semibold text-alert">{error}</p>}
    </div>
  );
}
