"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { renameTrip } from "@/app/actions";
import { NAME_MAX, NO_NAME } from "@/lib/title";
import { Busy } from "./Spinner";

/** Change the trip's name. A trip always has one. */
export default function RenameTrip({ tripId, name, onDone }: { tripId: number; name: string; onDone: () => void }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  const save = () => {
    if (!value.trim()) return setError(NO_NAME);
    run(async () => { const r = await renameTrip(tripId, value); if (r.error) setError(r.error); else onDone(); });
  };
  return (
    <div className="space-y-3">
      <label className="block"><span className="label">Trip name</span>
        <input className="input" value={value} autoFocus maxLength={NAME_MAX} onChange={(e) => { setError(null); setValue(e.target.value); }} /></label>
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <button type="button" className="btn w-full" disabled={pending} onClick={save}>
        {pending ? <Busy>Saving…</Busy> : "Save"}
      </button>
    </div>
  );
}
