"use client";

import { useState } from "react";
import { answerRide } from "@/app/accountActions";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import { Busy } from "./Spinner";

/** A day the rider answered for, with a way to put a wrong tap right. */
export default function ChangeRide({ day, label, rode }: { day: string; label: string; rode: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  return (
    <>
      <div className="flex min-h-12 items-center justify-between gap-3 border-t border-line">
        <span>{label}: {rode ? "ridden" : "not ridden"}</span>
        <button type="button" className="lnk" disabled={pending} onClick={() => work(async () => { const r = await answerRide(day, !rode); setError("error" in r ? r.error : null); })}>
          {pending ? <Busy>Saving</Busy> : rode ? "I didn't ride" : "I did ride"}
        </button>
      </div>
      <Problem>{error}</Problem>
    </>
  );
}
