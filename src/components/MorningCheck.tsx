"use client";

import { useOptimistic, useState, useTransition } from "react";
import { checkItem, haveEverything } from "@/app/actions";
import Icon from "./Icon";
import { Busy } from "./Spinner";
import { useWork } from "@/lib/useWork";

type Item = { id: number; name: string; packed: boolean; checked: boolean };

/** On the day the trip starts: the items marked important, as a last check before leaving (Jesse, Dec 26). */
export default function MorningCheck({ tripId, items, done }: { tripId: number; items: Item[]; done: boolean }) {
  const [list, patch] = useOptimistic(items, (s, p: { id: number; checked: boolean }) => s.map((i) => (i.id === p.id ? { ...i, checked: p.checked, packed: i.packed || p.checked } : i)));
  const [open, setOpen] = useState(!done);
  const [, start] = useTransition();
  const [pending, work] = useWork();
  const left = list.filter((i) => !i.checked).length;
  if (!open) return (
    <button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-[14px] bg-sand px-4 text-left font-semibold" onClick={() => setOpen(true)}>
      <Icon name="bell" className="text-sea-dark" />
      <span className="flex-1">{left ? `${left} important item${left === 1 ? "" : "s"} to check` : "You have everything with you"}</span>
      <Icon name="next" size={18} className="text-muted" />
    </button>
  );
  return (
    <section className="rounded-[20px] bg-sand p-[18px]">
      <p className="flex items-center gap-2 text-[15px] font-semibold text-sea-dark"><Icon name="bell" size={20} />Before you leave</p>
      <h2 className="mt-1 text-2xl leading-tight font-bold">Do you have these with you?</h2>
      <p className="mb-1.5 text-[15px] text-muted">The items you marked as important</p>
      <ul>
        {list.map((i) => (
          <li key={i.id} className="border-t border-[#f3d9c6]">
            <label className="flex min-h-[58px] cursor-pointer items-center gap-3.5 py-2">
              <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={i.checked} onChange={(e) => { const checked = e.target.checked; start(async () => { patch({ id: i.id, checked }); await checkItem(i.id, checked); }); }} />
              <span className="min-w-0 text-[17px] leading-snug font-semibold break-words">{i.name}<span className="block text-[15px] font-normal text-muted">{i.packed ? "Packed" : "Not packed yet"}</span></span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="btn mt-3 w-full" disabled={pending} onClick={() => work(async () => { await haveEverything(tripId); setOpen(false); })}>{pending ? <Busy>Saving…</Busy> : "I have everything"}</button>
      <p className="pt-1 text-center"><button type="button" className="lnk" onClick={() => setOpen(false)}>{done ? "Close" : "Check later"}</button></p>
    </section>
  );
}
