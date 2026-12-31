"use client";

import { useState } from "react";
import { addTripItem, saveListItem, type ItemInput } from "@/app/actions";
import AdminBox from "./AdminBox";
import CategoryPick from "./CategoryPick";
import { StepButtons, useSteps } from "./Steps";
import { useWork } from "@/lib/useWork";
import { openFresh } from "@/lib/working";

/**
 * Add or change an item, in short steps (Jesse, Dec 29: nothing below the edge): what it is, its category, when to pack it, and the rest.
 * The category has its own step, because it was easy to miss under the keyboard (Jesse, Dec 30). target:
 * - trip / forgot: added on a trip, and to the rider's own list unless it is only for that trip
 * - own / default: a list in Settings (id 0: a new item)
 */
export type Target = { on: "trip" | "forgot"; tripId: number } | { on: "own" | "default"; id: number };

export default function ItemForm({ target, categories, activities = [], known = [], admin = false, support = true, start, done, onAdded, remove }: {
  target: Target; categories: string[]; activities?: string[]; admin?: boolean;
  /** Ask where it goes with a support vehicle. */
  support?: boolean; start?: ItemInput; done?: string;
  /** Items the rider has on the own list: adding one again starts from how it was set. */ known?: ItemInput[];
  /** Added on a screen that stays open. */ onAdded?: (name: string) => void; /** The way to take it off the list, in the heading. */ remove?: React.ReactNode;
}) {
  const onTrip = target.on === "trip" || target.on === "forgot";
  const blank: ItemInput = { name: "", category: "", important: false, when: "all", border: false, camping: false, support: false, activities: [], onBike: false, qty: 1, toDefault: false };
  const [d, setD] = useState<ItemInput>(start ?? blank);
  const [found, setFound] = useState(""); // the known item that filled in the steps
  const [error, setError] = useState("");
  const [pending, work] = useWork();
  const set = (p: Partial<ItemInput>) => { setD((x) => ({ ...x, ...p })); setError(""); };
  const save = () => work(async () => {
    const r = "tripId" in target ? await addTripItem(target.tripId, d, target.on === "forgot" ? "forgot" : "added") : await saveListItem(target.on, target.id, d);
    if (r.error) return setError(r.error);
    if (done) openFresh(done); else onAdded?.(d.name.trim());
  });
  const chip = (on: boolean, label: string, click: () => void) => (
    <button key={label} type="button" aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`} onClick={click}>{label}</button>
  );
  const radio = (name: string, on: boolean, label: string, click: () => void, sub?: string) => (
    <label key={label} className="flex min-h-12 cursor-pointer items-center gap-3.5 py-1.5 text-[17px] leading-snug">
      <input type="radio" name={name} className="size-6 shrink-0 accent-sea" checked={on} onChange={click} />
      <span>{label}{sub && <span className="block text-[15px] text-muted">{sub}</span>}</span>
    </label>
  );
  const picked = [d.border, d.camping, d.support, d.activities.length > 0].filter(Boolean).length;
  const planned = "Also added to trips you have planned, except those you have started packing for";
  const isNew = onTrip || (target.on === "own" && !target.id);
  const saved = "id" in target && !!target.id;
  const { step, go, last } = useSteps(4, { pending, right: remove });
  /** From the name to the category: a name the rider already has fills in the rest as it was set. */
  const named = () => {
    const name = d.name.trim(), k = known.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (k && found !== k.name) { setD((x) => ({ ...k, toDefault: x.toDefault })); setFound(k.name); }
    else if (!k && found) { setD((x) => ({ ...blank, name, toDefault: x.toDefault })); setFound(""); }
  };
  const list = target.on === "default" ? "the Default list" : "your own list";

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (last) return save(); if (!step) named(); go(step + 1); }}>
      {step === 0 && (
        <>
          <label className="block"><span className="h2 mb-1.5 block">What is it?</span>
            <input className="input min-h-[54px] !text-[17px]" value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} /></label>
          {/* At the start, where an admin sees it (Jesse, Dec 30: "on the fly"). */}
          {admin && target.on !== "default" && (
            <AdminBox checked={!!d.toDefault} onChange={(v) => set({ toDefault: v, ...(v && d.when === "once" ? { when: "all" as const } : {}) })} title={saved ? "On the Default list" : "Add it to the Default list too"}
              sub={saved && start?.toDefault ? "Every new rider starts with it. What you change here is only for your own list." : "Every new rider starts with it. Riders who already have a list keep theirs as it is."} />
          )}
        </>
      )}

      {step === 1 && (
        <>
          <p className="text-[17px] text-muted">{d.name}{found && <span className="block text-[15px]">It is on your own list, so it is filled in as you set it.</span>}</p>
          <CategoryPick categories={categories} value={d.category} onChange={(category) => set({ category })} />
        </>
      )}

      {step === 2 && (
        <fieldset>
          <legend className="h2 mb-1">Pack it for</legend>
          {radio("when", d.when === "all", "Every trip", () => set({ when: "all" }), isNew && d.when === "all" ? planned : undefined)}
          {radio("when", d.when === "some", "Only some trips", () => set({ when: "some" }), isNew && d.when === "some" ? planned : undefined)}
          {d.when === "some" && (
            <div>
              <div className="flex flex-wrap gap-2">
                {chip(d.border, "Border crossings", () => set({ border: !d.border }))}
                {chip(d.camping, "Camping", () => set({ camping: !d.camping }))}
                {chip(d.support, "With a support vehicle", () => set({ support: !d.support }))}
                {activities.map((a) => chip(d.activities.includes(a), a, () => set({ activities: d.activities.includes(a) ? d.activities.filter((x) => x !== a) : [...d.activities, a] })))}
              </div>
              {picked > 1 && <p className="muted mt-1.5">Only on trips that have all of these.</p>}
            </div>
          )}
          {onTrip && !d.toDefault && radio("when", d.when === "once", "Only this trip", () => set({ when: "once", toDefault: false }))}
        </fieldset>
      )}

      {last && (
        <>
          <label className="flex cursor-pointer items-start gap-3.5 rounded-2xl bg-sand px-4 py-4">
            <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={d.important} onChange={(e) => set({ important: e.target.checked })} />
            <span className="text-[17px] leading-snug font-bold">Important Item<span className="block text-[15px] font-normal text-muted">Remind me on the morning of departure</span></span>
          </label>

          {support && !(d.when === "some" && d.support) && (
            <fieldset>
              <legend className="h2 mb-1">When there is a support vehicle</legend>
              {radio("side", d.onBike, "Keep it on the bike", () => set({ onBike: true }))}
              {radio("side", !d.onBike, "Put it in the vehicle", () => set({ onBike: false }))}
            </fieldset>
          )}

          <div className="flex items-center gap-2.5">
            <span className="h2 flex-1">How many</span>
            <button type="button" aria-label="One less" className="size-11 rounded-xl border border-line text-xl" onClick={() => set({ qty: Math.max(1, (d.qty ?? 1) - 1) })}>−</button>
            <b className="w-8 text-center text-lg">{d.qty ?? 1}</b>
            <button type="button" aria-label="One more" className="size-11 rounded-xl border border-line text-xl" onClick={() => set({ qty: (d.qty ?? 1) + 1 })}>＋</button>
          </div>
        </>
      )}

      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <StepButtons last={last} pending={pending} disabled={!d.name.trim() || (step > 0 && !d.category.trim()) || (step > 1 && d.when === "some" && !picked)} keep={saved ? save : undefined}
        label={saved ? "Save" : onTrip ? "Add it" : `Add it to ${list}`} />
    </form>
  );
}
