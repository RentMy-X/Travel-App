"use client";

import Link from "next/link";
import { useState } from "react";
import { answerRide } from "@/app/accountActions";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import { Busy } from "./Spinner";

/** A day the rider answered for, whether it counts, and a way to put a wrong tap right. `ask`: it waits for feedback. `late`: too late to say they did ride. */
export default function ChangeRide({ day, label, state, rode, ask, late }: { day: string; label: string; state: string; rode: boolean; ask: boolean; late: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const change = () => work(async () => {
    setError(null);
    const r = await answerRide(day, !rode);
    if ("error" in r) setError(r.error); else if (r.ask) router.push(`/beta-test/ride/${day}`);
  });
  return (
    <div className="border-t border-line py-2.5">
      <p className="leading-snug break-words"><b className="font-semibold">{label}:</b> {state}</p>
      <div className="flex flex-wrap gap-x-5">
        {ask && <Link href={`/beta-test/ride/${day}`} className="lnk">Give feedback</Link>}
        {(rode || !late) && <button type="button" className="lnk" disabled={pending} onClick={change}>{pending ? <Busy>Saving</Busy> : rode ? "I didn't ride" : "I did ride"}</button>}
      </div>
      <Problem>{error}</Problem>
    </div>
  );
}
