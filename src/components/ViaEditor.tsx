"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useWork } from "@/lib/useWork";
import { setLegVia } from "@/app/actions";
import type { Place } from "@/lib/types";
import PlacePicker from "./PlacePicker";
import { Busy } from "./Spinner";

/** Places to ride through on a day (via points), so the app's route matches the one in the GPS. */
export default function ViaEditor({ legId, start, back }: { legId: number; start: Place[]; back: string }) {
  const router = useRouter();
  const [via, setVia] = useState<(Place | null)[]>(start.length ? start : [null]);
  const [pending, run] = useWork();
  return (
    <div className="space-y-4">
      {via.map((v, i) => (
        <PlacePicker key={i} label={via.length > 1 ? `Place ${i + 1}` : "Ride through"} value={v} onChange={(p) => setVia(via.map((x, j) => (j === i ? p : x)))}
          onRemove={() => setVia(via.filter((_, j) => j !== i))} />
      ))}
      <button type="button" className="lnk" onClick={() => setVia([...via, null])}>Add another place</button>
      <button type="button" className="btn w-full" disabled={pending}
        onClick={() => run(async () => { await setLegVia(legId, via.filter((x): x is Place => !!x)); router.push(back); })}>
        {pending ? <Busy>Saving…</Busy> : "Save"}
      </button>
      <p className="muted text-center">The route and fuel stops are planned again by themselves.</p>
    </div>
  );
}
