"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { nudge } from "./Nudge";
import { TownsProgress } from "./ProgressBar";
import type { Progress } from "@/lib/progress";
import { postProgress, whyFailed } from "@/lib/progressClient";

/** On a new trip: has the app choose the overnight towns by itself, and says what to do if that fails. */
export default function SuggestStops({ tripId }: { tripId: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [final, setFinal] = useState(false); // trying again would give the same answer
  const [busy, setBusy] = useState(true);
  const [progress, setProgress] = useState<Progress | null>(null);
  const started = useRef(false);
  const run = useCallback(async (skip = false) => {
    setBusy(true); setError(null); setProgress(null);
    try {
      const { ok, j } = await postProgress(`/api/trips/${tripId}/stops`, { skip }, setProgress);
      setFinal(!!j.final);
      if (!ok) throw new Error(j.error ?? "The towns along your route could not be looked up.");
      router.refresh();
      nudge();
    } catch (e) {
      setError(whyFailed(e, "The towns along your route could not be looked up.", !skip));
      setBusy(false);
    }
  }, [tripId, router]);
  useEffect(() => { if (!started.current) { started.current = true; run(); } }, [run]);

  if (busy) return <TownsProgress p={progress} />;
  return (
    <div className="space-y-2">
      <p className="font-semibold text-alert">{error}</p>
      {!final && <button type="button" className="btn w-full" onClick={() => run()}>Try again</button>}
      <button type="button" className={final ? "btn w-full" : "lnk"} onClick={() => run(true)}>Go on without them, I&apos;ll add stops myself</button>
    </div>
  );
}
