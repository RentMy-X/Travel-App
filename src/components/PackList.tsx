"use client";

import { useOptimistic, useState, useTransition } from "react";
import { addTripItem, removeTripItem, setItem } from "@/app/actions";
import CategoryPicker from "./CategoryPicker";
import { LOCATION_LABEL, type Location, type TripItem } from "@/lib/types";

type Item = TripItem & { hint: string | null };

export default function PackList({ tripId, kind, support, bike, items, categories }: {
  tripId: number; kind: string; support: boolean; bike: boolean; items: Item[]; categories: string[];
}) {
  const [list, patch] = useOptimistic(items, (state: Item[], p: { id: number; packed?: boolean; qty?: number; location?: Location; remove?: boolean }) =>
    p.remove ? state.filter((i) => i.id !== p.id) : state.map((i) => (i.id === p.id ? { ...i, ...p } : i)),
  );
  const [, start] = useTransition();
  const [hidePacked, setHidePacked] = useState(false);
  const update = (id: number, p: { packed?: boolean; qty?: number; location?: Location }) =>
    start(async () => { patch({ id, ...p }); await setItem(id, p); });
  const remove = (id: number) => start(async () => { patch({ id, remove: true }); await removeTripItem(id); });

  const packed = list.filter((i) => i.packed).length;
  const groups: { title: string; items: Item[] }[] = [];
  const keyOf = (i: Item) => (support ? LOCATION_LABEL[i.location] : i.category);
  for (const i of list) {
    if (hidePacked && i.packed) continue;
    const k = keyOf(i);
    let g = groups.find((x) => x.title === k);
    if (!g) groups.push((g = { title: k, items: [] }));
    g.items.push(i);
  }
  if (support) groups.sort((a, b) => a.title.localeCompare(b.title));

  return (
    <>
      <div className="flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-sea" style={{ width: `${list.length ? (100 * packed) / list.length : 0}%` }} />
        </div>
        <span className="text-sm font-medium">{packed}/{list.length} packed</span>
      </div>
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={hidePacked} onChange={(e) => setHidePacked(e.target.checked)} /> Hide packed items
      </label>
      {support && <p className="muted">Split between the bike and the support vehicle. Tap the location to move an item.</p>}

      {groups.map((g) => (
        <section key={g.title} className="card p-0">
          <h3 className="border-b border-line px-4 py-2 text-sm font-semibold uppercase tracking-wide text-muted">{g.title}</h3>
          <ul className="divide-y divide-line">
            {g.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-4 py-2.5">
                <input type="checkbox" className="size-6 accent-sea" checked={i.packed} onChange={(e) => update(i.id, { packed: e.target.checked })} aria-label={`Packed ${i.name}`} />
                <div className="min-w-0 flex-1">
                  <p className={i.packed ? "text-muted line-through" : ""}>{i.name}</p>
                  <p className="text-xs text-muted">
                    {support && i.category}
                    {i.hint && <span className="text-sun"> {support ? "· " : ""}{i.hint}, maybe leave it?</span>}
                  </p>
                </div>
                {(i.source === "clothing" || Number(i.qty) > 1) && (
                  <span className="flex items-center gap-1">
                    <button type="button" className="size-7 rounded-lg border border-line" onClick={() => update(i.id, { qty: Math.max(0, Number(i.qty) - 1) })}>−</button>
                    <span className="w-6 text-center font-medium">{Number(i.qty)}</span>
                    <button type="button" className="size-7 rounded-lg border border-line" onClick={() => update(i.id, { qty: Number(i.qty) + 1 })}>＋</button>
                  </span>
                )}
                {support && (
                  <button type="button" className="rounded-lg border border-line px-2 py-1 text-xs"
                    onClick={() => update(i.id, { location: i.location === "bike" ? "vehicle" : "bike" })}>
                    {i.location === "bike" ? "🏍️" : "🚙"}
                  </button>
                )}
                <button type="button" className="px-1 text-muted" onClick={() => remove(i.id)} aria-label={`Remove ${i.name}`}>✕</button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <AddItem tripId={tripId} kind={kind} bike={bike} categories={categories} />
      <p className="muted text-xs">Clothing amounts follow the weather and your rules. An amount you change by hand stays as you set it.</p>
    </>
  );
}

export function AddItem({ tripId, kind, bike, categories, source = "added", title = "Add something" }: {
  tripId: number; kind: string; bike: boolean; categories: string[]; source?: "added" | "forgot"; title?: string;
}) {
  const [bikeOk, setBikeOk] = useState(true);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [remember, setRemember] = useState<"like" | "kind" | "all" | "none">("like");
  const [pending, start] = useTransition();
  const add = () => start(async () => { await addTripItem(tripId, name, category, remember, source, bikeOk); setName(""); setCategory(""); setBikeOk(true); });
  return (
    <section className="card space-y-3">
      <h3 className="h2">{title}</h3>
      <div className="flex gap-2">
        <input className="input" placeholder="Item" value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (name.trim()) add(); } }} />
        <button type="button" className="btn" disabled={!name.trim() || pending} onClick={add}>Add</button>
      </div>
      <CategoryPicker categories={categories} value={category} onChange={setCategory} />
      {(bike || /camp/i.test(category)) && (
        <div className="flex items-center gap-2 text-sm">
          <span className="flex-1">Fits on the motorcycle?</span>
          <button type="button" className={`chip ${bikeOk ? "chip-on" : ""}`} onClick={() => setBikeOk(true)}>Yes</button>
          <button type="button" className={`chip ${!bikeOk ? "chip-on" : ""}`} onClick={() => setBikeOk(false)}>No, too big</button>
        </div>
      )}
      <div className="space-y-1 text-sm">
        <p className="label">Remember it for</p>
        {([
          ["like", "Trips like this (same type of travel and trip kind)"],
          ["kind", `All ${kind} trips`],
          ["all", "Every trip"],
          ["none", "Just this trip"],
        ] as const).map(([v, l]) => (
          <label key={v} className="flex items-center gap-2 py-1">
            <input type="radio" name={`remember-${source}`} className="accent-sea" checked={remember === v} onChange={() => setRemember(v)} /> {l}
          </label>
        ))}
      </div>
    </section>
  );
}
