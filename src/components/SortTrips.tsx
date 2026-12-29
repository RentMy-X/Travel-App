"use client";

import { useEffect, useState } from "react";
import { saveTripSort } from "@/app/actions";
import { TRIP_SORTS, type TripSort } from "@/lib/sortTrips";
import { useWork } from "@/lib/useWork";
import Icon from "./Icon";
import Spinner from "./Spinner";

/** "Sort: Leaving date" above the trips. A tap opens the orders to choose from; choosing one saves it and closes. */
export default function SortTrips({ now }: { now: TripSort }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(now);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  const choose = (by: TripSort) => {
    if (pending) return;
    if (by === now) { setOpen(false); return; }
    setPick(by); setError(null);
    run(async () => {
      try {
        const r = await saveTripSort(by);
        if (r.error) { setError(r.error); setPick(now); } else setOpen(false);
      } catch { setError("Not saved. Check your connection and try again."); setPick(now); }
    });
  };
  return (
    <div className="!mb-2.5">
      <button type="button" aria-haspopup="dialog" aria-expanded={open} className="flex min-h-11 items-center gap-2 text-left text-base font-medium text-sea-dark"
        onClick={() => { setPick(now); setError(null); setOpen(true); }}>
        <Icon name="sort" size={20} /><span>Sort: <b>{TRIP_SORTS[now][0]}</b></span><Icon name="next" size={18} className="rotate-90" />
      </button>
      {open && (
        <div className="fixed inset-0 z-[1550] flex items-end justify-center bg-black/40" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="sort-trips" className="max-h-dvh w-full max-w-xl overflow-y-auto rounded-t-[22px] bg-paper px-5 pt-1.5 pb-[calc(12px+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 id="sort-trips" className="h2">Sort my trips by</h2>
              <button type="button" aria-label="Close" className="-mr-2.5 flex size-11 items-center justify-center rounded-xl active:bg-sand" onClick={() => setOpen(false)}><Icon name="close" size={24} /></button>
            </div>
            <div role="radiogroup" aria-labelledby="sort-trips">
              {(Object.keys(TRIP_SORTS) as TripSort[]).map((by) => (
                <button key={by} type="button" role="radio" aria-checked={pick === by} autoFocus={by === now} disabled={pending} className="row" onClick={() => choose(by)}>
                  <span aria-hidden className={`size-6 shrink-0 rounded-full ${pick === by ? "border-[7px] border-sea" : "border-2 border-[#8a8d90]"}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] leading-snug font-semibold">{TRIP_SORTS[by][0]}</span>
                    <span className="block text-[15px] leading-snug text-muted">{TRIP_SORTS[by][1]}</span>
                  </span>
                  {pending && pick === by && <Spinner />}
                </button>
              ))}
            </div>
            {error && <p role="alert" className="pt-2 font-semibold text-alert">{error}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
