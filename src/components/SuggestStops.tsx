"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { nudge } from "./Nudge";
import { Busy } from "./Spinner";

/** On a new trip: has the app choose the overnight towns by itself, and says what to do if that fails. */
export default function SuggestStops({ tripId }: { tripId: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const started = useRef(false);
  const run = useCallback(async (skip = false) => {
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/trips/${tripId}/stops`, { method: "POST", body: JSON.stringify({ skip }), signal: AbortSignal.timeout(280_000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "The towns along your route could not be looked up.");
      router.refresh();
      nudge();
    } catch (e) {
      setError(e instanceof Error && e.name !== "TimeoutError" && !(e instanceof TypeError) ? e.message : "The towns along your route could not be looked up. Check your connection.");
      setBusy(false);
    }
  }, [tripId, router]);
  useEffect(() => { if (!started.current) { started.current = true; run(); } }, [run]);

  if (busy) return <p className="muted text-sm"><Busy>Looking for towns along your route…</Busy></p>;
  return (
    <div className="space-y-2">
      <p className="font-semibold text-alert">{error}</p>
      <button type="button" className="btn w-full" onClick={() => run()}>Try again</button>
      <button type="button" className="lnk" onClick={() => run(true)}>Go on without them, I&apos;ll add stops myself</button>
    </div>
  );
}
