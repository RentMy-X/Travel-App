"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { setItem } from "@/app/actions";
import Saved from "./Saved";
import Icon from "./Icon";
import type { TripItem } from "@/lib/types";

/** key: the last part of the address of its own screen. why: what the app went by, in a few words. */
type Item = TripItem & { key: string; why: string; hint: string | null };

/**
 * The packing list of a trip, where a rider does everything (Jesse, Dec 30): tick, add, and tap an item to change it.
 * `saved`: the item that was just added, `at`: the one that was open. Both open their heading.
 */
export default function PackList({ tripId, support, group, undated, items, made, saved, at }: {
  tripId: number; support: boolean; group: boolean; undated: boolean; items: Item[]; /** What this list was made for: days, weather, plans. */ made: string; saved?: string; at?: string;
}) {
  const [list, patch] = useOptimistic(items, (state: Item[], p: { id: number; packed: boolean }) => state.map((i) => (i.id === p.id ? { ...i, packed: p.packed } : i)));
  const [, start] = useTransition();
  const [hidePacked, setHidePacked] = useState(false);
  const [side, setSide] = useState<"all" | "bike" | "vehicle">("all");
  const here = saved ?? at;
  useEffect(() => { if (at && !saved) document.getElementById(`item-${at}`)?.scrollIntoView({ block: "center" }); }, [at, saved]);

  // Group gear that someone else carries stays in sight but isn't part of the rider's own packing (Jesse, Dec 25).
  const own = list.filter((i) => !i.other_carries);
  const packed = own.filter((i) => i.packed).length;
  const sideOf = (i: Item) => (i.location === "bike" ? "bike" : "vehicle");
  const shown = support && side !== "all" ? list.filter((i) => sideOf(i) === side) : list;
  const groups: { title: string; items: Item[] }[] = [];
  for (const i of shown) {
    let g = groups.find((x) => x.title === i.category);
    if (!g) groups.push((g = { title: i.category, items: [] }));
    g.items.push(i);
  }
  // Headings the rider opened or closed by hand; otherwise only the first with something left to pack is open.
  const start0 = items.find((i) => i.key === here)?.category;
  const [opened, setOpened] = useState<Record<string, boolean>>(start0 ? { [start0]: true } : {});
  const firstOpen = groups.find((g) => g.items.some((i) => !i.packed && !i.other_carries))?.title ?? groups[0]?.title;
  const [auto] = useState(start0 ?? firstOpen);
  const isOpen = (t: string) => opened[t] ?? (groups.some((g) => g.title === auto) ? t === auto : t === firstOpen);

  const row = (i: Item) => (
    <div className="flex items-center gap-1" id={`item-${i.key}`}>
      <label className="flex min-h-[54px] cursor-pointer items-center self-stretch pr-3.5">
        <input type="checkbox" aria-label={`${i.name} packed`} className={`size-[26px] shrink-0 accent-sea ${i.other_carries ? "invisible" : ""}`} disabled={i.other_carries} checked={i.packed}
          onChange={(e) => { const p = e.target.checked; start(async () => { patch({ id: i.id, packed: p }); await setItem(i.id, { packed: p }); }); }} />
      </label>
      <Link href={`/trips/${tripId}/pack/item/${i.key}`} className="flex min-h-[54px] min-w-0 flex-1 items-center gap-2.5 py-2 active:bg-sand">
        <span className="min-w-0 flex-1">
          <span className={`block text-[17px] leading-snug font-medium break-words ${i.other_carries ? "text-muted" : i.packed ? "text-muted line-through" : ""}`}>{Number(i.qty) > 1 && `${Number(i.qty)} × `}{i.name}</span>
          {i.shared ? <span className="block text-[15px] leading-snug text-muted">{i.other_carries ? "Shared, someone else carries it" : "Shared, you carry it"}</span> : i.why && <span className="block text-[15px] leading-snug text-muted">{i.why}</span>}
          {i.hint && !i.other_carries && <span className="block text-[15px] leading-snug text-[#854d0e]">{i.hint[0].toUpperCase() + i.hint.slice(1)}, maybe leave it?</span>}
        </span>
        {i.important && !i.other_carries && <span role="img" aria-label="Important Item, reminder on the morning of departure" className="flex shrink-0 text-sea-dark"><Icon name="bell" size={19} /></span>}
        {support && !i.other_carries && <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${sideOf(i) === "bike" ? "bg-[#fef3c7] text-[#854d0e]" : "bg-[#ededec] text-muted"}`}>{sideOf(i) === "bike" ? "Bike" : "Vehicle"}</span>}
        <Icon name="next" size={16} className="shrink-0 text-[#8a8d90]" />
      </Link>
    </div>
  );
  return (
    <>
      {made && <p className="leading-snug"><b>Made for this trip:</b> {made}</p>}
      <div className="flex items-center gap-3 font-semibold">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-sea" style={{ width: `${own.length ? (100 * packed) / own.length : 0}%` }} />
        </div>
        <span>{packed} of {own.length} packed</span>
      </div>
      <Link href={`/trips/${tripId}/pack/add`} className="btn w-full">Add an item</Link>

      {support && (
        <div className="flex gap-1 rounded-[13px] bg-[#f1f1f0] p-1">
          {([["all", "Everything"], ["bike", "Bike"], ["vehicle", "Vehicle"]] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)}
              className={`min-h-11 flex-auto rounded-[10px] px-1 font-semibold ${side === k ? "bg-white text-ink" : "text-muted"}`}>{label}{k !== "all" && ` (${own.filter((i) => sideOf(i) === k).length})`}</button>
          ))}
        </div>
      )}
      {!shown.length && <p className="muted">{side === "all" ? "Nothing here yet." : "Nothing here yet. Tap an item under Everything to move it here."}</p>}

      <div>
        {groups.map((g) => {
          const mine = g.items.filter((i) => !i.other_carries), theirs = g.items.length - mine.length;
          const left = mine.filter((i) => !i.packed).length, open = isOpen(g.title);
          return (
            <section key={g.title}>
              <button type="button" className="row" aria-expanded={open} onClick={() => setOpened({ ...opened, [g.title]: !open })}>
                <span className="min-w-0 flex-1">
                  <span className={`block leading-snug font-bold ${open ? "text-[19px]" : "text-[17px]"}`}>{g.title}</span>
                  <span className="block text-[15px] text-muted">{mine.length ? `${mine.length} item${mine.length === 1 ? "" : "s"}, ${left ? (left < mine.length ? `${left} to pack` : "nothing packed yet") : "all packed"}` : "Nothing for you to carry"}{theirs ? `, ${theirs} carried by others` : ""}</span>
                </span>
                <Icon name="next" size={18} className={`text-[#8a8d90] transition ${open ? "rotate-90" : ""}`} />
              </button>
              {open && (
                <ul className="pb-3">
                  {g.items.filter((i) => !(hidePacked && i.packed)).map((i) => <li key={i.id} className="border-t border-line">{saved === i.key ? <Saved under={i.category}>{row(i)}</Saved> : row(i)}</li>)}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {packed > 0 && <p className="border-t border-line pt-1 text-center"><button type="button" className="lnk !text-muted" onClick={() => setHidePacked(!hidePacked)}>{hidePacked ? "Show packed items" : "Hide packed items"}</button></p>}
      <p className="muted">{undated ? "What to wear appears here once you set dates, because it follows the weather. " : ""}Tap an item to change how many, when you pack it, or where it goes{group ? ", or to share it with the group" : ""}. The app remembers it for your next trips.</p>
    </>
  );
}
