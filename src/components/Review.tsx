"use client";

import { useOptimistic, useState } from "react";
import { useWork } from "@/lib/useWork";
import { finishReview, neverPack, setItem } from "@/app/actions";
import { AddItem } from "./PackList";
import type { TripItem } from "@/lib/types";

export default function Review({ tripId, kind, bike, early, reviewed, notes, items, forgot, categories }: {
  tripId: number; kind: string; bike: boolean; early: boolean; reviewed: boolean; notes: string; items: TripItem[]; forgot: TripItem[]; categories: string[];
}) {
  const [list, patch] = useOptimistic(items, (s, p: { id: number; unused: boolean }) => s.map((i) => (i.id === p.id ? { ...i, unused: p.unused } : i)));
  const [dropped, setDropped] = useState<number[]>([]);
  const [text, setText] = useState(notes);
  const [pending, start] = useWork();

  return (
    <>
      {early && !reviewed && <p className="rounded-lg bg-sun-light p-3 text-sm text-sun">This trip hasn&apos;t ended yet. You can start the review now and finish it when you&apos;re back.</p>}
      {reviewed && <p className="rounded-lg bg-sand p-3 text-sm">Reviewed ✓. You can still change things and save again.</p>}

      <section className="card space-y-2 p-0">
        <div className="px-4 pt-4">
          <h2 className="h2">What didn&apos;t you use?</h2>
          <p className="muted">Tick items you took but never used. After a few trips the packing list flags them.</p>
        </div>
        <ul className="divide-y divide-line">
          {list.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-2.5">
              <input type="checkbox" className="size-6 accent-sun" checked={i.unused} aria-label={`Didn't use ${i.name}`}
                onChange={(e) => start(async () => { patch({ id: i.id, unused: e.target.checked }); await setItem(i.id, { unused: e.target.checked }); })} />
              <span className="flex-1">{i.name}{Number(i.qty) > 1 ? ` ×${Number(i.qty)}` : ""}</span>
              {i.unused && i.item_id && !dropped.includes(i.item_id) && (
                <button type="button" className="text-xs text-alert underline"
                  onClick={() => start(async () => { setDropped([...dropped, i.item_id!]); await neverPack(i.item_id!, tripId); })}>
                  Never pack again
                </button>
              )}
              {i.item_id && dropped.includes(i.item_id) && <span className="text-xs text-muted">removed from list</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        {forgot.length > 0 && (
          <div className="card">
            <h3 className="h2">Forgotten</h3>
            <ul className="mt-1 list-disc pl-5 text-sm">{forgot.map((f) => <li key={f.id}>{f.name}</li>)}</ul>
          </div>
        )}
        <AddItem tripId={tripId} kind={kind} bike={bike} categories={categories} source="forgot" title="What did you forget?" />
      </section>

      <section className="card space-y-2">
        <h2 className="h2">What would you change next time?</h2>
        <textarea className="input min-h-28" value={text} onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Fewer shirts, the guesthouse had a pool, fuel at Calvinia was closed on Sunday" />
        <p className="muted">These notes are shown when you plan a similar trip.</p>
      </section>

      <button type="button" className="btn w-full" disabled={pending} onClick={() => start(() => finishReview(tripId, text))}>
        {reviewed ? "Save review" : "Finish review"}
      </button>
    </>
  );
}
