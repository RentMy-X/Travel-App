"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { renameTrip } from "@/app/actions";
import { Busy } from "./Spinner";

/** The trip's name on the Overview, with Rename / Save / Cancel. Blank means "Unnamed trip". */
export default function RenameTrip({ tripId, name }: { tripId: number; name: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(name);
  const [saved, setSaved] = useState(false);
  const [pending, run] = useWork();
  const shown = name.trim() || "Unnamed trip";

  if (!open)
    return (
      <div>
        <p className="text-lg font-bold">{shown}</p>
        <button type="button" className="text-sm text-sea underline" onClick={() => { setValue(name); setSaved(false); setOpen(true); }}>Rename trip</button>
        {saved && <span className="ml-2 text-sm font-medium text-sea">✓ Saved</span>}
      </div>
    );
  return (
    <div className="space-y-2 rounded-xl bg-sand p-3">
      <label className="block"><span className="label">Trip name</span>
        <input className="input" value={value} autoFocus maxLength={120} placeholder="Unnamed trip" onChange={(e) => setValue(e.target.value)} /></label>
      <div className="flex gap-2">
        <button type="button" className="btn flex-1" disabled={pending}
          onClick={() => run(async () => { await renameTrip(tripId, value); setOpen(false); setSaved(true); })}>
          {pending ? <Busy>Saving…</Busy> : "Save"}
        </button>
        <button type="button" className="btn-ghost" disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}
