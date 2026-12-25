"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { renameTrip } from "@/app/actions";
import { Busy } from "./Spinner";

/** Change the trip's name. Blank means "Unnamed trip". */
export default function RenameTrip({ tripId, name, onDone }: { tripId: number; name: string; onDone: () => void }) {
  const [value, setValue] = useState(name);
  const [pending, run] = useWork();
  return (
    <div className="space-y-3">
      <label className="block"><span className="label">Trip name</span>
        <input className="input" value={value} autoFocus maxLength={120} placeholder="Unnamed trip" onChange={(e) => setValue(e.target.value)} /></label>
      <button type="button" className="btn w-full" disabled={pending} onClick={() => run(async () => { await renameTrip(tripId, value); onDone(); })}>
        {pending ? <Busy>Saving…</Busy> : "Save"}
      </button>
    </div>
  );
}
