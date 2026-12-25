"use client";

import { nudge } from "./Nudge";
import { useOptimistic, useState, useTransition } from "react";
import { addTripItem, removeTripItem, setItem } from "@/app/actions";
import CategoryPicker from "./CategoryPicker";
import Icon from "./Icon";
import { Busy } from "./Spinner";
import type { Location, TripItem } from "@/lib/types";

type Item = TripItem & { hint: string | null };
type Patch = { packed?: boolean; qty?: number; location?: Location; shared?: boolean; other_carries?: boolean };

export default function PackList({ tripId, kind, support, bike, group, undated, items, categories, clothing }: {
  tripId: number; kind: string; support: boolean; bike: boolean; group: boolean; undated: boolean; items: Item[]; categories: string[]; clothing?: string;
}) {
  const [list, patch] = useOptimistic(items, (state: Item[], p: { id: number; remove?: boolean } & Patch) =>
    p.remove ? state.filter((i) => i.id !== p.id) : state.map((i) => (i.id === p.id ? { ...i, ...p } : i)),
  );
  const [, start] = useTransition();
  const [hidePacked, setHidePacked] = useState(false);
  const [side, setSide] = useState<"bike" | "vehicle">("bike");
  const [menu, setMenu] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const update = (id: number, p: Patch) =>
    start(async () => { patch({ id, ...p }); await setItem(id, p); });
  const remove = (id: number) => start(async () => { patch({ id, remove: true }); await removeTripItem(id); });

  // Group gear that someone else carries stays in sight but isn't part of the rider's own packing (Jesse, Dec 25).
  const own = list.filter((i) => !i.other_carries);
  const packed = own.filter((i) => i.packed).length;
  const sideOf = (i: Item) => (i.location === "bike" ? "bike" : "vehicle");
  const here = support ? list.filter((i) => sideOf(i) === side) : list;
  const groups: { title: string; items: Item[] }[] = [];
  for (const i of here) {
    let g = groups.find((x) => x.title === i.category);
    if (!g) groups.push((g = { title: i.category, items: [] }));
    g.items.push(i);
  }
  // Categories the rider opened or closed by hand; otherwise only the first with something left to pack is open.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const firstOpen = groups.find((g) => g.items.some((i) => !i.packed && !i.other_carries))?.title ?? groups[0]?.title;
  const [auto] = useState(firstOpen);
  const isOpen = (t: string) => opened[t] ?? (groups.some((g) => g.title === auto) ? t === auto : t === firstOpen);

  return (
    <>
      <div className="flex items-center gap-3 font-semibold">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-sea" style={{ width: `${own.length ? (100 * packed) / own.length : 0}%` }} />
        </div>
        <span>{packed} of {own.length} packed</span>
      </div>

      {support && (
        <div className="flex gap-1 rounded-[13px] bg-[#f1f1f0] p-1">
          {([["bike", "On the bike"], ["vehicle", "In the vehicle"]] as const).map(([k, label]) => {
            const n = own.filter((i) => sideOf(i) === k);
            return (
              <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)}
                className={`min-h-[46px] flex-1 rounded-[10px] font-semibold ${side === k ? "bg-white text-ink" : "text-muted"}`}>{label} ({n.length})</button>
            );
          })}
        </div>
      )}
      {support && !here.length && <p className="muted">Nothing here yet. Move an item here with the three dots next to it.</p>}

      <div>
        {groups.map((g) => {
          const mine = g.items.filter((i) => !i.other_carries), theirs = g.items.length - mine.length;
          const left = mine.filter((i) => !i.packed).length;
          const open = isOpen(g.title);
          return (
            <section key={g.title}>
              <button type="button" className="row" aria-expanded={open} onClick={() => setOpened({ ...opened, [g.title]: !open })}>
                <span className="min-w-0 flex-1">
                  <span className={`block leading-snug font-bold ${open ? "text-[19px]" : "text-[17px]"}`}>{g.title}</span>
                  <span className="block text-[15px] text-muted">{left ? `${mine.length} item${mine.length === 1 ? "" : "s"}${left < mine.length ? `, ${left} to pack` : ""}` : mine.length ? "All packed" : "Nothing for you to carry"}{theirs ? `, ${theirs} carried by others` : ""}{g.title === "Clothing" && clothing ? `, for ${clothing}` : ""}</span>
                </span>
                <Icon name="next" size={18} className={`text-[#8a8d90] transition ${open ? "rotate-90" : ""}`} />
              </button>
              {open && (
                <ul className="pb-3">
                  {g.items.filter((i) => !(hidePacked && i.packed)).map((i) => (
                    <li key={i.id} className="border-t border-line first:border-0">
                      <div className="flex items-center">
                        <label className="flex min-h-[54px] min-w-0 flex-1 cursor-pointer items-center gap-3.5 py-1.5">
                          <input type="checkbox" className={`size-[26px] shrink-0 accent-sea ${i.other_carries ? "invisible" : ""}`} disabled={i.other_carries} checked={i.packed} onChange={(e) => update(i.id, { packed: e.target.checked })} />
                          <span className="min-w-0">
                            <span className={`block text-[17px] leading-snug font-medium break-words ${i.other_carries ? "text-muted" : i.packed ? "text-muted line-through" : ""}`}>{Number(i.qty) > 1 && `${Number(i.qty)} × `}{i.name}</span>
                            {i.shared && <span className="block text-sm text-muted">{i.other_carries ? "Shared, someone else carries it" : "Shared, you carry it"}</span>}
                            {i.hint && !i.other_carries && <span className="block text-sm text-[#854d0e]">{i.hint[0].toUpperCase() + i.hint.slice(1)}, maybe leave it?</span>}
                          </span>
                        </label>
                        <button type="button" aria-label={`Change ${i.name}`} aria-expanded={menu === i.id} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted active:bg-sand" onClick={() => setMenu(menu === i.id ? null : i.id)}><Icon name="more" /></button>
                      </div>
                      {menu === i.id && (
                        <div className="mb-2 flex flex-wrap items-center gap-x-5 rounded-[14px] bg-[#f4f4f3] px-3.5 py-1.5">
                          <span className="flex items-center gap-1 py-1">
                            <button type="button" aria-label="One less" className="size-11 rounded-xl border border-line bg-white text-xl" onClick={() => update(i.id, { qty: Math.max(1, Number(i.qty) - 1) })}>−</button>
                            <b className="w-9 text-center">{Number(i.qty)}</b>
                            <button type="button" aria-label="One more" className="size-11 rounded-xl border border-line bg-white text-xl" onClick={() => update(i.id, { qty: Number(i.qty) + 1 })}>＋</button>
                          </span>
                          {support && <button type="button" className="lnk" onClick={() => { setMenu(null); update(i.id, { location: sideOf(i) === "bike" ? "vehicle" : "bike" }); }}>{sideOf(i) === "bike" ? "Move to the vehicle" : "Move to the bike"}</button>}
                          <button type="button" className="lnk !text-alert" onClick={() => { setMenu(null); remove(i.id); }}>Take off the list</button>
                          {group && i.source !== "clothing" && (
                            <div className="w-full border-t border-line">
                              <label className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
                                <input type="checkbox" className="size-[22px] accent-sea" checked={!!i.shared} onChange={(e) => update(i.id, { shared: e.target.checked, other_carries: false })} />
                                Shared with the group
                              </label>
                              {i.shared && (
                                <fieldset className="pb-2">
                                  <legend className="text-[15px] text-muted">Who carries it?</legend>
                                  <div className="mt-1.5 flex flex-wrap gap-2">
                                    <button type="button" aria-pressed={!i.other_carries} className={`chip ${!i.other_carries ? "chip-on" : ""}`} onClick={() => update(i.id, { other_carries: false })}>I carry it</button>
                                    <button type="button" aria-pressed={!!i.other_carries} className={`chip ${i.other_carries ? "chip-on" : ""}`} onClick={() => update(i.id, { other_carries: true, packed: false })}>Someone else does</button>
                                  </div>
                                </fieldset>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 border-t border-line">
        <button type="button" className="lnk" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? "Close" : "Add an item"}</button>
        {packed > 0 && <button type="button" className="lnk !text-muted" onClick={() => setHidePacked(!hidePacked)}>{hidePacked ? "Show packed items" : "Hide packed items"}</button>}
      </div>
      {adding && <AddItem tripId={tripId} kind={kind} bike={bike} categories={categories} />}
      {group && <p className="muted">Riding in a group: tap the three dots next to an item to share it, and say who carries it.</p>}
      <p className="muted">{undated ? "Your clothing appears here once you set dates, because it follows the weather." : "Clothing amounts follow the weather and your rules. An amount you change by hand stays as you set it."}</p>
    </>
  );
}

export function AddItem({ tripId, kind, bike, categories, source = "added" }: {
  tripId: number; kind: string; bike: boolean; categories: string[]; source?: "added" | "forgot";
}) {
  const [bikeOk, setBikeOk] = useState(true);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [remember, setRemember] = useState<"like" | "kind" | "all" | "none">("like");
  const [added, setAdded] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const add = () => start(async () => { await addTripItem(tripId, name, category, remember, source, bikeOk); nudge(); setAdded(name.trim()); setName(""); setCategory(""); setBikeOk(true); });
  return (
    <section className="space-y-4">
      <label className="block"><span className="label">{source === "forgot" ? "What did you forget?" : "Item"}</span>
        <input className="input" value={name} onChange={(e) => { setName(e.target.value); setAdded(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (name.trim()) add(); } }} /></label>
      <CategoryPicker categories={categories} value={category} onChange={setCategory} />
      {(bike || /camp/i.test(category)) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex-1 font-semibold">Fits on the motorcycle?</span>
          <button type="button" aria-pressed={bikeOk} className={`chip ${bikeOk ? "chip-on" : ""}`} onClick={() => setBikeOk(true)}>Yes</button>
          <button type="button" aria-pressed={!bikeOk} className={`chip ${!bikeOk ? "chip-on" : ""}`} onClick={() => setBikeOk(false)}>No, too big</button>
        </div>
      )}
      <fieldset>
        <legend className="font-semibold">Remember it for</legend>
        {([
          ["like", "Trips like this one"],
          ["kind", `All ${kind.toLowerCase()} trips`],
          ["all", "Every trip"],
          ["none", "Just this trip"],
        ] as const).map(([v, l]) => (
          <label key={v} className="flex min-h-11 items-center gap-3">
            <input type="radio" name={`remember-${source}`} className="size-[22px] accent-sea" checked={remember === v} onChange={() => setRemember(v)} /> {l}
          </label>
        ))}
      </fieldset>
      <button type="button" className={source === "forgot" ? "btn-ghost w-full" : "btn w-full"} disabled={!name.trim() || pending} onClick={add}>{pending ? <Busy>Adding…</Busy> : "Add it"}</button>
      {added && <p role="status" className="font-semibold">{added} is added.</p>}
    </section>
  );
}
