"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { appAmount, setItem, setItemDefault } from "@/app/actions";
import AdminBox from "./AdminBox";
import { Busy } from "./Spinner";
import Icon from "./Icon";
import type { Location, TripItem } from "@/lib/types";

/** appQty: what the app would pack of this clothing, when the rider changed it by hand. onDefault: for an admin, whether it is on the Default list. */
type Item = TripItem & { hint: string | null; appQty?: number | null; onDefault?: boolean };
type Patch = { packed?: boolean; important?: boolean; qty?: number; location?: Location; shared?: boolean; other_carries?: boolean; onDefault?: boolean };

export default function PackList({ tripId, support, group, undated, items, clothing, washing }: {
  tripId: number; support: boolean; group: boolean; undated: boolean; items: Item[]; clothing?: string; /** Days between washing, when the trip is longer than that. */ washing?: number;
}) {
  const [list, patch] = useOptimistic(items, (state: Item[], p: { id: number } & Patch) =>
    state.map((i) => (i.id === p.id ? { ...i, ...p } : i)),
  );
  const [busy, start] = useTransition();
  const [hidePacked, setHidePacked] = useState(false);
  const [side, setSide] = useState<"bike" | "vehicle">("bike");
  const [menu, setMenu] = useState<number | null>(null);
  const update = (id: number, p: Patch) =>
    start(async () => { patch({ id, ...p }); await setItem(id, p); });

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
              {open && g.title === "Clothing" && washing && g.items.some((i) => i.source === "clothing") && (
                <p className="pb-2 text-[15px] leading-snug">Enough for {washing} days, because you wash your clothes every {washing} days. <Link href="/settings/clothing" className="font-semibold text-sea-dark">Change</Link></p>
              )}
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
                        {i.important && !i.other_carries && <span role="img" aria-label="Important Item, reminder on the morning of departure" className="flex shrink-0 text-sea-dark"><Icon name="bell" size={20} /></span>}
                        <button type="button" aria-label={`Change ${i.name}`} aria-expanded={menu === i.id} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted active:bg-sand" onClick={() => setMenu(menu === i.id ? null : i.id)}><Icon name="more" /></button>
                      </div>
                      {menu === i.id && (
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-5 rounded-[14px] bg-[#f4f4f3] px-3.5 py-1.5">
                          <label className="flex min-h-14 w-full cursor-pointer items-start gap-3.5 py-2 text-[17px] leading-snug font-semibold">
                            <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={!!i.important} onChange={(e) => update(i.id, { important: e.target.checked })} />
                            <span>Important Item<span className="block text-[15px] font-normal text-muted">Remind me on the morning of departure</span></span>
                          </label>
                          <span className="flex w-full items-center gap-1 py-1">
                            <span className="flex-1 text-[17px] font-semibold">How many</span>
                            <button type="button" aria-label="One less" className="size-11 rounded-xl border border-line bg-white text-xl" onClick={() => update(i.id, { qty: Math.max(1, Number(i.qty) - 1) })}>−</button>
                            <b className="w-9 text-center">{Number(i.qty)}</b>
                            <button type="button" aria-label="One more" className="size-11 rounded-xl border border-line bg-white text-xl" onClick={() => update(i.id, { qty: Number(i.qty) + 1 })}>＋</button>
                          </span>
                          {i.appQty != null && (
                            <button type="button" className="lnk w-full text-left" disabled={busy} onClick={() => start(() => appAmount(i.id))}>{busy ? <Busy>Working it out…</Busy> : `Use the app's amount (${i.appQty})`}</button>
                          )}
                          {i.source !== "clothing" && (
                            <Link href={`/trips/${tripId}/pack/category/${i.id}`} className="flex min-h-[52px] w-full items-center gap-3 border-t border-line py-1">
                              <span className="min-w-0 flex-1 text-[17px] leading-snug font-semibold">Category<span className="block text-[15px] font-normal text-muted">{i.category}</span></span>
                              <span className="font-semibold text-sea-dark">Change</span>
                            </Link>
                          )}
                          {i.onDefault != null && (
                            <div className="w-full py-1.5"><AdminBox checked={i.onDefault} onChange={(v) => start(async () => { patch({ id: i.id, onDefault: v }); await setItemDefault(i.id, v); })} title="On the Default list" sub="Every new rider starts with it" /></div>
                          )}
                          {support && <button type="button" className="lnk" onClick={() => { setMenu(null); update(i.id, { location: sideOf(i) === "bike" ? "vehicle" : "bike" }); }}>{sideOf(i) === "bike" ? "Move to the vehicle" : "Move to the bike"}</button>}
                          <Link href={`/trips/${tripId}/pack/off/${i.id}`} className="lnk">Take off the list</Link>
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

      <div className="border-t border-line pt-3.5 text-center">
        <Link href={`/trips/${tripId}/pack/add`} className="btn w-full">Add an item</Link>
        {packed > 0 && <button type="button" className="lnk !text-muted" onClick={() => setHidePacked(!hidePacked)}>{hidePacked ? "Show packed items" : "Hide packed items"}</button>}
      </div>
      {group && <p className="muted">Riding in a group: tap the three dots next to an item to share it, and say who carries it.</p>}
      <p className="muted">{undated ? "Your clothing appears here once you set dates, because it follows the weather." : "Clothing amounts follow the weather and your rules. An amount you change by hand stays as you set it."}</p>
    </>
  );
}
