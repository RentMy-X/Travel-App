"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useWork } from "@/lib/useWork";
import { finishReview, neverPack, setItem } from "@/app/actions";
import AddForm from "./AddForm";
import { Stepped, StepScreenHead } from "./Steps";
import { Screen, ScreenHead } from "./Screen";
import { Busy } from "./Spinner";
import type { TripItem } from "@/lib/types";

const TITLES = ["What didn't you use?", "What did you forget?", "What would you change?"];

/** After the trip: three questions, one at a time. */
export default function Review({ tripId, trip, admin, early, reviewed, notes, items, forgot, categories, activities, activityNotes, washing }: {
  tripId: number; trip: string; admin: boolean; early: boolean; reviewed: boolean; notes: string; items: TripItem[]; forgot: TripItem[]; categories: string[]; activities: string[]; activityNotes: Record<string, string>; washing: number;
}) {
  const [list, patch] = useOptimistic(items, (s, p: { id: number; unused: boolean }) => s.map((i) => (i.id === p.id ? { ...i, unused: p.unused } : i)));
  const [step, setStep] = useState(0);
  const [dropped, setDropped] = useState<number[]>([]);
  const [text, setText] = useState(notes);
  const [, tick] = useTransition();
  const [pending, start] = useWork();
  const [adding, setAdding] = useState(false); // the screen for something that was forgotten
  const go = (n: number) => { setStep(n); window.scrollTo(0, 0); };

  if (adding) return (
    <Stepped>
      <StepScreenHead title={TITLES[1]} sub="The app packs it on your next trips" onBack={() => setAdding(false)} />
      <Screen><AddForm to={{ trip: tripId, forgot: true }} activities={activities} notes={activityNotes} washing={washing} categories={categories} admin={admin} onAdded={() => { setAdding(false); window.scrollTo(0, 0); }} onBack={() => setAdding(false)} /></Screen>
    </Stepped>
  );
  return (
    <>
      <ScreenHead back={`/trips/${tripId}`} title={TITLES[step]} sub={`${trip}, question ${step + 1} of 3`} />
      <Screen>
        {early && !reviewed && step === 0 && <p className="rounded-[14px] bg-sun-light px-3.5 py-3">This trip hasn&apos;t ended yet. You can start now and finish when you&apos;re back.</p>}
        {step === 0 && (
          <>
            <p className="leading-snug text-muted">Tick what stayed in the bag. After a few trips the app suggests leaving it at home.</p>
            {!list.length && <p>There was nothing on this trip&apos;s packing list.</p>}
            <ul>
              {list.map((i) => (
                <li key={i.id} className="flex items-center gap-3 border-t border-line">
                  <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-[17px] font-medium">
                    <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={i.unused}
                      onChange={(e) => tick(async () => { patch({ id: i.id, unused: e.target.checked }); await setItem(i.id, { unused: e.target.checked }); })} />
                    <span className="min-w-0 break-words">{Number(i.qty) > 1 ? `${Number(i.qty)} × ` : ""}{i.name}</span>
                  </label>
                  {i.unused && i.item_id && !dropped.includes(i.item_id) && (
                    <button type="button" className="lnk shrink-0 !text-[15px] !text-alert" onClick={() => tick(async () => { setDropped([...dropped, i.item_id!]); await neverPack(i.item_id!, tripId); })}>Never pack again</button>
                  )}
                  {i.item_id && dropped.includes(i.item_id) && <span className="muted shrink-0">Off your list</span>}
                </li>
              ))}
            </ul>
          </>
        )}
        {step === 1 && (
          <>
            {forgot.length > 0 && <p><b>Noted so far:</b> {forgot.map((f) => f.name).join(", ")}.</p>}
            <button type="button" className="btn-ghost w-full" onClick={() => { setAdding(true); window.scrollTo(0, 0); }}>{forgot.length ? "Add another item" : "Add an item"}</button>
          </>
        )}
        {step === 2 && (
          <label className="block">
            <span className="mb-3 block leading-snug text-muted">You see these notes when you pack for a similar trip.</span>
            <textarea className="input min-h-40" value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: fewer shirts, the guesthouse had a pool, fuel at Calvinia was closed on Sunday" />
          </label>
        )}
        <div className="space-y-1 pt-2">
          {step < 2 ? <button type="button" className="btn w-full" onClick={() => go(step + 1)}>Next</button>
            : <button type="button" className="btn w-full" disabled={pending} onClick={() => start(() => finishReview(tripId, text))}>{pending ? <Busy>Saving…</Busy> : reviewed ? "Save the review" : "Finish the review"}</button>}
          {step > 0 ? <p className="text-center"><button type="button" className="lnk" onClick={() => go(step - 1)}>Previous question</button></p>
            : <p className="pt-1 text-center text-[15px] text-muted">Then: what you forgot, and notes for next time.</p>}
        </div>
      </Screen>
    </>
  );
}
