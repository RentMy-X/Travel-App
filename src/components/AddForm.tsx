"use client";

import { useState } from "react";
import { addListItem, addTripItem, type NewItem } from "@/app/actions";
import AdminBox from "./AdminBox";
import CategoryPick from "./CategoryPick";
import MoreOptions from "./MoreOptions";
import { Busy } from "./Spinner";
import { useWork } from "@/lib/useWork";
import { openFresh } from "@/lib/working";

/**
 * Add an item: what it is and its heading, nothing else (Jesse, Dec 30). How many and when to pack it start as on every trip, and are changed
 * on the item's own screen. `to`: a trip (also what was forgotten there), or a list in My Settings.
 */
export default function AddForm({ to, categories, admin = false, back, onAdded }: {
  to: { trip: number; forgot?: boolean } | { list: "own" | "default" }; categories: string[]; admin?: boolean;
  /** The list that opens afterwards, where the item went. */ back?: string; /** On a screen that stays open instead. */ onAdded?: () => void;
}) {
  const [d, setD] = useState<NewItem>({ name: "", category: "", important: false });
  const [error, setError] = useState("");
  const [pending, work] = useWork();
  const set = (p: Partial<NewItem>) => { setD((x) => ({ ...x, ...p })); setError(""); };
  const onTrip = "trip" in to, def = !onTrip && to.list === "default", clothes = d.category === "Clothing";
  const save = () => work(async () => {
    const r = onTrip ? await addTripItem(to.trip, d, to.forgot) : await addListItem(to.list, d);
    if (r.error) return setError(r.error);
    if (back) openFresh(`${back}?item=${r.at}`); else onAdded?.();
  });
  return (
    <form data-full className="space-y-4 short:space-y-3" onSubmit={(e) => { e.preventDefault(); if (!pending) save(); }}>
      <label className="block"><span className="h2 mb-1.5 block">What is it?</span>
        <input className="input !text-[17px]" value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} /></label>
      <CategoryPick categories={categories} value={d.category} onChange={(category) => set({ category })} />
      <MoreOptions sub={onTrip && !to.forgot ? "Important, only for this trip" : "Important"}>
        <Tick checked={d.important} onChange={(important) => set({ important })} title="Important Item" sub="Remind me on the morning of departure" />
        {onTrip && !to.forgot && <Tick checked={!!d.once} onChange={(once) => set({ once, ...(once ? { toDefault: false } : {}) })} title="Only for this trip" sub="Otherwise the app remembers it for your next trips" />}
        {admin && !def && !d.once && !clothes && <AdminBox checked={!!d.toDefault} onChange={(toDefault) => set({ toDefault })} title="Add it to the Default list too" sub="Every new rider starts with it. Riders who already have a list keep theirs." />}
      </MoreOptions>
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <button className="btn w-full" disabled={pending || !d.name.trim() || !d.category.trim()}>{pending ? <Busy>Adding…</Busy> : "Add it"}</button>
    </form>
  );
}

export function Tick({ checked, onChange, title, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: string; sub?: string; disabled?: boolean }) {
  return (
    <label className="flex min-h-13 cursor-pointer items-start gap-3.5 py-1.5 text-[17px] leading-snug font-semibold">
      <input type="checkbox" className="size-[26px] shrink-0 accent-sea" disabled={disabled} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{title}{sub && <span className="block text-[15px] font-normal text-muted">{sub}</span>}</span>
    </label>
  );
}
