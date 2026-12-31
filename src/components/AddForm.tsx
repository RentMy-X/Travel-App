"use client";

import { useState } from "react";
import { addListItem, addTripItem, type ItemChange, type NewItem } from "@/app/actions";
import AdminBox from "./AdminBox";
import CategoryPick from "./CategoryPick";
import Icon from "./Icon";
import ItemForm, { type Form, TITLES } from "./ItemForms";
import NameBox from "./NameBox";
import RuleLines, { Line } from "./RuleLines";
import { Busy } from "./Spinner";
import { useStepHead } from "./Steps";
import { useUnits } from "./UnitsProvider";
import { ruleFields } from "@/lib/itemFields";
import type { ItemView } from "@/lib/itemView";
import { orList, weatherText } from "@/lib/packing";
import { useWork } from "@/lib/useWork";
import { openFresh } from "@/lib/working";

const START: Omit<ItemView, "name" | "category"> = { ref: null, important: false, onBike: false, amount: { days_per_item: null, fixed: 1, min_qty: 1, max_qty: null }, when: { cond: "always", cond_value: null, activities: [] }, trips: { border: false, camping: false, support: false } };

/**
 * Add an item: what it is and its heading are all that has to be answered (Jesse, Dec 30). The rest is on the next screen, with the same
 * choices as an item that exists: how many, weather, activities (Jesse, Dec 31). `to`: a trip (also what was forgotten there), or a list in My Settings.
 */
export default function AddForm({ to, categories, activities, notes, washing, admin = false, back, onAdded, onBack }: {
  to: { trip: number; forgot?: boolean } | { list: "own" | "default" }; categories: string[]; activities: string[]; /** What removing an activity does. */ notes: Record<string, string>; washing: number; admin?: boolean;
  /** The list that opens afterwards, where the item went. */ back?: string; /** On a screen that stays open instead. */ onAdded?: () => void; onBack?: () => void;
}) {
  const u = useUnits();
  const [name, setName] = useState(""), [category, setCategory] = useState("");
  const [view, setView] = useState(START), [rule, setRule] = useState<ItemChange>({}); // rule: only what was chosen
  const [once, setOnce] = useState(false), [toDefault, setToDefault] = useState(false);
  const [at, setAt] = useState<"start" | "more" | Form>("start");
  const [error, setError] = useState("");
  const [pending, work] = useWork();
  const trip = "trip" in to, forgot = trip && !!to.forgot, def = !trip && to.list === "default", clothes = !once && category.trim().toLowerCase() === "clothing";
  // By days is only for clothing, and only some trips only for the rest: what was chosen under another heading waits there.
  const item: ItemView = { ...view, name: name.trim(), category, trips: clothes ? null : view.trips, amount: clothes || view.amount.days_per_item == null ? view.amount : START.amount };
  const show = (a: typeof at) => { setError(""); setAt(a); window.scrollTo(0, 0); };
  useStepHead(at === "start" ? { onBack } : at === "more" ? { title: item.name || "Add an item", sub: category, onBack: () => { if (!pending) show("start"); } } : { title: TITLES[at], sub: item.name, onBack: () => show("more") });

  const change = (c: ItemChange) => {
    const f = ruleFields(c, { ...item.when, days_per_item: item.amount.days_per_item }, clothes), v = f.v;
    if (f.error) return setError(f.error);
    setView({ ...view, ...(c.onBike != null ? { onBike: c.onBike } : {}), ...(c.trips ? { trips: c.trips } : {}),
      ...(c.when ? { when: { cond: v.cond as ItemView["when"]["cond"], cond_value: v.cond_value as string | null, activities: v.activities as string[] } } : {}),
      ...(c.amount && !clothes ? { amount: { ...START.amount, fixed: v.qty as number } } : c.amount || c.limits ? { amount: { ...item.amount, ...(v as Partial<ItemView["amount"]>) } } : {}) });
    // Another way of counting starts again with its own limits.
    setRule({ ...rule, ...(c.amount && (c.amount.days == null) !== (item.amount.days_per_item == null) ? { limits: undefined } : {}), ...c });
    show("more");
  };
  const add = () => work(async () => {
    const amount = rule.amount && (clothes || rule.amount.days == null) ? rule.amount : undefined;
    const d: NewItem = { name, category, important: view.important, once, toDefault: toDefault && !once && !clothes, rule: once ? { amount, onBike: rule.onBike } : { ...rule, amount, trips: clothes ? undefined : rule.trips } };
    const r = trip ? await addTripItem(to.trip, d, forgot) : await addListItem(to.list, d);
    if (r.error) return setError(r.error);
    if (back) openFresh(`${back}?item=${r.at}`); else onAdded?.();
  });
  if (at !== "start" && at !== "more") return <ItemForm form={at} item={item} pending={false} save={change} error={error} clear={() => setError("")} washing={washing} categories={categories} activities={activities} notes={notes} />;

  const ready = !!item.name && !!category.trim();
  const button = <button className="btn w-full" disabled={pending || !ready}>{pending ? <Busy>Adding…</Busy> : "Add it"}</button>;
  const wrong = error && <p role="alert" className="font-semibold text-alert">{error}</p>;
  const says = once ? "Only for this trip" : [weatherText(item.when, u), item.when.activities.length > 0 && orList(item.when.activities), view.important && "important"].filter(Boolean).join(", ");
  const form = (body: React.ReactNode, className: string) => <form data-full className={className} onSubmit={(e) => { e.preventDefault(); if (!pending && ready) add(); }}>{body}</form>;
  if (at === "start") return form(
    <>
      <NameBox value={name} onChange={(n) => { setName(n); setError(""); }} />
      <CategoryPick categories={categories} value={category} onChange={(c) => { setCategory(c); setError(""); }} />
      <button type="button" className="row w-full rounded-2xl !border-0 bg-[#fff3ea] px-4 text-left disabled:opacity-60" disabled={pending || !ready} onClick={() => show("more")}>
        <span className="min-w-0 flex-1"><span className="block text-[17px] leading-snug font-semibold">How many, weather, activities</span><span className="block text-[15px] leading-snug text-muted">{Object.keys(rule).length || view.important || once ? says : ready ? "On all trips, unless you change it" : "First choose a heading"}</span></span>
        <Icon name="next" size={18} className="text-[#8a8d90]" />
      </button>
      {wrong}
      {button}
    </>, "space-y-4 short:space-y-2.5");
  return form(
    <>
      <section className="-mx-1 rounded-2xl bg-[#fff3ea] px-4 pt-2.5 pb-1">
        <h2 className="h2">{once ? "On this trip" : def ? "The rule for new riders" : "Your rule, for every trip"}</h2>
        <p className="mb-1.5 text-[15px] leading-snug text-muted">{once ? "The app doesn't pack it on your next trips" : trip && !forgot ? "This trip gets it in any case" : clothes ? "The app uses it to work out how many" : "The app uses it to choose what to pack"}</p>
        <RuleLines item={item} open={show} once={once} />
        {!view.trips?.support && <Line label="Bike or vehicle" value={view.onBike ? "On the bike" : "In the vehicle"} onClick={() => show("side")} />}
      </section>
      <div>
        <Tick checked={view.important} onChange={(important) => setView({ ...view, important })} title="Important Item" sub="Remind me on the morning of departure" />
        {trip && !forgot && <Tick checked={once} onChange={(o) => { setOnce(o); if (o) setToDefault(false); }} title="Only for this trip" />}
      </div>
      {admin && !def && !once && !clothes && <AdminBox checked={toDefault} onChange={setToDefault} title="Add it to the Default list too" tight />}
      {wrong}
      {button}
    </>, "space-y-2.5");
}

export function Tick({ checked, onChange, title, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: string; sub?: string; disabled?: boolean }) {
  return (
    <label className="flex min-h-13 cursor-pointer items-start gap-3.5 py-1.5 text-[17px] leading-snug font-semibold">
      <input type="checkbox" className="size-[26px] shrink-0 accent-sea" disabled={disabled} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{title}{sub && <span className="block text-[15px] font-normal text-muted">{sub}</span>}</span>
    </label>
  );
}
