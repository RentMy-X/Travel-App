"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { undoNewTowns } from "@/app/actions";
import { useWork } from "@/lib/useWork";
import { Busy } from "./Spinner";

/** Puts the days back as they were before "New towns". */
export default function UndoTowns({ tripId, text = "Undo" }: { tripId: number; text?: string }) {
  const router = useRouter();
  const [pending, start] = useWork();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button type="button" className="lnk" disabled={pending} onClick={() => start(async () => {
        setError(null);
        try { const r = await undoNewTowns(tripId); if (r.error) setError(r.error); else router.replace(`/trips/${tripId}`); } catch { setError("That didn't go through. Try again."); }
      })}>{pending ? <Busy>Putting your towns back…</Busy> : text}</button>
      {error && <p className="font-semibold text-alert">{error}</p>}
    </>
  );
}
