"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { moveTrip } from "@/app/actions";
import { addDays, daysBetween, fmtRange, isUndated, today } from "@/lib/dates";
import { Busy } from "./Spinner";

/** Move the whole trip to a new start or end date, or give a trip without dates its first ones. */
export default function MoveTrip({ tripId, start: from, end, month, fixed = [], onDone }: { tripId: number; start: string; end: string; month?: number | null; fixed?: string[]; onDone: () => void }) {
  const undated = isUndated(from);
  // Without dates, start from the month the rider had in mind (the next one to come), otherwise a week from now.
  const [start] = useState(() => {
    if (!undated) return from;
    const now = today(), y = +now.slice(0, 4), first = (yr: number) => `${yr}-${String(month).padStart(2, "0")}-01`;
    return !month ? addDays(now, 7) : first(y) > now ? first(y) : first(y + 1);
  });
  const [newStart, setNewStart] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  const len = daysBetween(from, end);
  const newEnd = addDays(newStart, len);
  const shift = daysBetween(start, newStart);

  return (
    <div className="space-y-3">
      <p className="muted text-sm">{undated ? `Your trip is ${len + 1} days long. Pick the day you leave or the day you are back. Weather and your clothing plan follow from the dates.` : `Every day, stop and rest day moves along. The trip stays ${len + 1} days long.`}{!undated && fixed.length > 0 && ` The fixed days in ${fixed.join(" and ")} move along too.`}</p>
      <div className="flex gap-2">
        <label className="min-w-0 flex-1"><span className="label">{undated ? "Leave" : "New start"}</span>
          <input type="date" className="input" value={newStart} onChange={(e) => e.target.value && setNewStart(e.target.value)} /></label>
        <label className="min-w-0 flex-1"><span className="label">{undated ? "or back" : "or new end"}</span>
          <input type="date" className="input" value={newEnd} onChange={(e) => e.target.value && setNewStart(addDays(e.target.value, -len))} /></label>
      </div>
      {shift !== 0 && (
        <p className="text-sm">New dates: <b>{fmtRange(newStart, newEnd)}</b> ({Math.abs(shift)} day{Math.abs(shift) > 1 ? "s" : ""} {shift < 0 ? "earlier" : "later"})</p>
      )}
      {error && <p className="text-sm text-alert">{error}</p>}
      <button type="button" className="btn w-full" disabled={pending || (shift === 0 && !undated)}
        onClick={() => run(async () => {
          setError(null);
          const r = await moveTrip(tripId, newStart);
          if (r.error) setError(r.error); else onDone();
        })}>
        {pending ? <Busy>{undated ? "Saving… (fetching weather)" : "Moving…"}</Busy> : undated ? "Set these dates" : "Move the trip"}
      </button>
    </div>
  );
}
