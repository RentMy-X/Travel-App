"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { moveTrip } from "@/app/actions";
import { addDays, daysBetween, fmtRange } from "@/lib/dates";
import { Busy } from "./Spinner";

/** Move the whole trip to a new start or end date. */
export default function MoveTrip({ tripId, start, end, onDone }: { tripId: number; start: string; end: string; onDone: () => void }) {
  const [newStart, setNewStart] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  const len = daysBetween(start, end);
  const newEnd = addDays(newStart, len);
  const shift = daysBetween(start, newStart);

  return (
    <div className="space-y-3">
      <p className="muted text-sm">Every day, stop and rest day moves along. The trip stays {len + 1} days long.</p>
      <div className="flex gap-2">
        <label className="flex-1"><span className="label">New start</span>
          <input type="date" className="input" value={newStart} onChange={(e) => e.target.value && setNewStart(e.target.value)} /></label>
        <label className="flex-1"><span className="label">or new end</span>
          <input type="date" className="input" value={newEnd} onChange={(e) => e.target.value && setNewStart(addDays(e.target.value, -len))} /></label>
      </div>
      {shift !== 0 && (
        <p className="text-sm">New dates: <b>{fmtRange(newStart, newEnd)}</b> ({Math.abs(shift)} day{Math.abs(shift) > 1 ? "s" : ""} {shift < 0 ? "earlier" : "later"})</p>
      )}
      {error && <p className="text-sm text-alert">{error}</p>}
      <button type="button" className="btn w-full" disabled={pending || shift === 0}
        onClick={() => run(async () => {
          setError(null);
          const r = await moveTrip(tripId, newStart);
          if (r.error) setError(r.error); else onDone();
        })}>
        {pending ? <Busy>Moving…</Busy> : "Move the trip"}
      </button>
    </div>
  );
}
