"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { nudge } from "./Nudge";
import { Busy } from "./Spinner";

/** The two answers to "Suggest new towns?". `reveal` scrolls to them when the question has just come up on a long page. */
export default function NewTowns({ tripId, reveal = false }: { tripId: number; reveal?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"yes" | "keep" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (reveal) box.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [reveal]);

  const answer = async (keep: boolean) => {
    if (busy) return;
    setBusy(keep ? "keep" : "yes"); setError(null);
    try {
      const r = await fetch(`/api/trips/${tripId}/towns`, { method: "POST", body: JSON.stringify({ keep }), signal: AbortSignal.timeout(280_000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "The towns along your route could not be looked up.");
      // New towns are best seen in the list of days.
      if (j.was) router.push(`/trips/${tripId}?was=${j.was}`);
      router.refresh();
      nudge();
    } catch (e) {
      setError(e instanceof Error && e.name !== "TimeoutError" && !(e instanceof TypeError) ? e.message : "The towns along your route could not be looked up. Check your connection.");
      setBusy(null);
    }
  };

  return (
    <div ref={box} className="space-y-2.5">
      {busy === "yes" ? <p className="muted text-sm"><Busy>Looking for towns along your route. This can take a minute…</Busy></p>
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
