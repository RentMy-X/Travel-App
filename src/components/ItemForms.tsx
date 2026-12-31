"use client";

import Link from "next/link";
import { useState } from "react";
import type { ItemChange } from "@/app/actions";
import ActivityEdit from "./ActivityEdit";
import { Tick } from "./AddForm";
import CategoryPick from "./CategoryPick";
import NameBox from "./NameBox";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";
import type { ItemView } from "@/lib/itemView";
import { amountFor, isWeather, orList, UNCATEGORIZED, weatherText } from "@/lib/packing";

/** The questions behind an item's screen, one screen each. Done saves and goes back to the item. */
export type Form = "amount" | "when" | "limits" | "trips" | "name" | "side";
export const TITLES: Record<Form, string> = { amount: "How many", when: "When to pack it", limits: "Least and most", trips: "Only on some trips", name: "Name and heading", side: "Bike or vehicle" };
type P = { item: ItemView; pending: boolean; save: (c: ItemChange) => void; error: string; clear: () => void };
type Lists = { washing: number; categories: string[]; activities: string[]; /** What removing an activity does. */ notes: Record<string, string> };

export default function ItemForm({ form, washing, categories, activities, notes, ...p }: P & Lists & { form: Form }) {
  return form === "amount" ? <AmountForm {...p} washing={washing} /> : form === "limits" ? <LimitsForm {...p} /> : form === "trips" ? <TripsForm {...p} /> : form === "side" ? <SideForm {...p} />
    : form === "name" ? <NameForm {...p} categories={categories} /> : <WhenForm {...p} activities={activities} notes={notes} />;
}
const num = (s: string) => parseFloat(s.replace(",", "."));

function Ask({ pending, error, submit, disabled, children }: { pending: boolean; error: string; submit: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <form data-full className="space-y-4 short:space-y-2.5" onSubmit={(e) => { e.preventDefault(); if (!pending) submit(); }}>
      {children}
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <button className="btn w-full short:min-h-12" disabled={pending || disabled}>{pending ? <Busy>Saving…</Busy> : "Done"}</button>
    </form>
  );
}
const Radio = ({ name, on, label, click }: { name: string; on: boolean; label: React.ReactNode; click: () => void }) => (
  <label className="flex min-h-[42px] short:min-h-[34px] cursor-pointer items-center gap-3.5 text-[17px] leading-snug">
    <input type="radio" name={name} className="size-6 shrink-0 accent-sea" checked={on} onChange={click} /><span>{label}</span>
  </label>
);
const Stepper = ({ value, set, label }: { value: number; set: (n: number) => void; label: string }) => (
  <div className="flex items-center gap-3" role="group" aria-label={label}>
    <button type="button" aria-label="One less" className="size-12 rounded-xl border border-line text-2xl" onClick={() => set(Math.max(1, value - 1))}>−</button>
    <b className="w-10 text-center text-2xl">{value}</b>
    <button type="button" aria-label="One more" className="size-12 rounded-xl border border-line text-2xl" onClick={() => set(value + 1)}>＋</button>
  </div>
);

function AmountForm({ item, pending, save, error, clear, washing }: P & { washing: number }) {
  const { amount } = item, clothes = !item.trips;
  const [byDays, setByDays] = useState(amount.days_per_item != null);
  const [days, setDays] = useState(String(amount.days_per_item ?? 1));
  const [qty, setQty] = useState(amount.days_per_item == null ? amountFor(amount, 1) : 1);
  const v = num(days), ok = v > 0, put = (s: string) => { setDays(s); clear(); };
  const more = (up: boolean) => put(String(!ok ? 1 : up ? (v >= 1 ? Math.floor(v) + 1 : Math.min(1, Math.round((v + 0.25) * 100) / 100)) : v > 1 ? Math.max(1, Math.ceil(v) - 1) : Math.max(0.25, Math.round((v - 0.25) * 100) / 100)));
  const n = (d: number) => (!ok ? "–" : amountFor({ ...(amount.days_per_item == null ? { fixed: 0, min_qty: 1, max_qty: null } : amount), days_per_item: v }, Math.min(d, washing)));
  const sq = "size-12 shrink-0 rounded-xl border border-line text-2xl";
  return (
    <Ask pending={pending} error={error} submit={() => save({ amount: { days: byDays ? (ok ? v : 0) : null, qty } })}>
      {clothes && (
        <div className="flex gap-2">
          <button type="button" aria-pressed={!byDays} className={`chip ${byDays ? "" : "chip-on"}`} onClick={() => { setByDays(false); clear(); }}>Same for every trip</button>
          <button type="button" aria-pressed={byDays} className={`chip ${byDays ? "chip-on" : ""}`} onClick={() => setByDays(true)}>By days</button>
        </div>
      )}
      {byDays ? (
        <>
          <section>
            <h2 className="h2">One lasts me</h2>
            <p className="mt-1 mb-2 text-[15px] leading-snug text-muted">For two a day, use 0.5.</p>
            <div className="flex items-center gap-3">
              <button type="button" aria-label="Less" className={sq} onClick={() => more(false)}>−</button>
              <input aria-label="Days one lasts" inputMode="decimal" className="input h-12 !w-24 text-center !text-2xl font-bold" value={days} onChange={(e) => put(e.target.value)} />
              <button type="button" aria-label="More" className={sq} onClick={() => more(true)}>＋</button>
              <span className="text-[19px] font-semibold">{ok && v <= 1 ? "day" : "days"}</span>
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-2">
              {([["0.5", "Half a day"], ["1", "1 day"], ["2", "2 days"], ["3", "3 days"]] as const).map(([x, l]) => <button key={x} type="button" className="min-h-11 rounded-xl border border-line px-1 text-[15px] font-semibold" onClick={() => put(x)}>{l}</button>)}
            </div>
          </section>
          <div className="leading-snug">
            <p aria-live="polite" className="font-semibold">You will pack {n(3)} for 3 days, {n(7)} for 7 days.</p>
            <p className="mt-1 text-[15px] text-muted">On longer trips you pack for {washing} days, because you wash every {washing} days. <Link href="/settings/clothing" className="font-semibold text-sea-dark">Change</Link></p>
          </div>
        </>
      ) : <section><h2 className="h2 mb-2.5">How many on every trip?</h2><Stepper value={qty} set={setQty} label="How many" /></section>}
    </Ask>
  );
}

function LimitsForm({ item, pending, save, error, clear }: P) {
  const [min, setMin] = useState(String(item.amount.min_qty)), [max, setMax] = useState(item.amount.max_qty != null ? String(item.amount.max_qty) : ""), [extra, setExtra] = useState(String(item.amount.fixed));
  const field = (label: string, val: string, set: (s: string) => void, hint?: string) => (
    <label className="block"><span className="h2 mb-1.5 block">{label}</span><input className="input !w-32" inputMode="numeric" value={val} placeholder={hint} onChange={(e) => { set(e.target.value); clear(); }} /></label>
  );
  return (
    <Ask pending={pending} error={error} submit={() => save({ limits: { min: num(min) || 0, max: max.trim() ? num(max) || null : null, extra: num(extra) || 0 } })}>
      <p className="text-[15px] leading-snug text-muted">The app never packs less or more than this, however long the trip is.</p>
      {field("At least", min, setMin)}{field("At most", max, setMax, "No limit")}{field("Extra, on top of the days", extra, setExtra)}
    </Ask>
  );
}

function TripsForm({ item, pending, save, error }: P) {
  const [t, setT] = useState(item.trips!), n = [t.border, t.camping, t.support].filter(Boolean).length;
  return (
    <Ask pending={pending} error={error} submit={() => save({ trips: t })}>
      <div>
        <Tick checked={t.border} onChange={(border) => setT({ ...t, border })} title="Border crossings" sub="Trips that go into another country" />
        <Tick checked={t.camping} onChange={(camping) => setT({ ...t, camping })} title="Camping" sub="Trips with a night in a tent" />
        <Tick checked={t.support} onChange={(support) => setT({ ...t, support })} title="With a support vehicle" sub="Too big or heavy for the bike" />
      </div>
      <p aria-live="polite" className="leading-snug"><b>Packed</b> {n ? n > 1 ? "only on trips that have all of these" : "only on these trips" : "on all trips, because nothing is ticked"}</p>
    </Ask>
  );
}

function SideForm({ item, pending, save, error }: P) {
  const [bike, setBike] = useState(item.onBike);
  return (
    <Ask pending={pending} error={error} submit={() => save({ onBike: bike })}>
      <fieldset>
        <legend className="h2 mb-1.5">On a trip with a support vehicle</legend>
        <Radio name="side" on={bike} label="On the bike" click={() => setBike(true)} /><Radio name="side" on={!bike} label="In the vehicle" click={() => setBike(false)} />
      </fieldset>
      <p className="text-[15px] leading-snug text-muted">Without a support vehicle everything goes on the bike.</p>
    </Ask>
  );
}

function NameForm({ item, pending, save, error, clear, categories }: P & { categories: string[] }) {
  const [name, setName] = useState(item.name), [category, setCategory] = useState(item.category);
  return (
    <Ask pending={pending} error={error} disabled={!name.trim() || !category.trim()} submit={() => save({ name, category })}>
      <NameBox value={name} onChange={(n) => { setName(n); clear(); }} />
      <CategoryPick categories={categories} value={category} onChange={(c) => { setCategory(c); clear(); }} />
    </Ask>
  );
}

/** The amount each kind of weather starts with; the temperatures in °C. */
const WEATHER = [["cold", "Cold", "Below", 12], ["hot", "Hot", "Above", 25], ["rain", "Rainy", "Chance of rain from", 40]] as const;

/** The weather, and apart from it the activities (Jesse, Dec 31). */
function WhenForm({ item, pending, save, error, clear, activities, notes }: P & { activities: string[]; notes: Record<string, string> }) {
  const u = useUnits(), was = item.when, isTemp = (c: string) => c === "cold" || c === "hot";
  const [cond, setCond] = useState(was.cond);
  const [value, setValue] = useState(isWeather(was.cond) && was.cond_value ? (isTemp(was.cond) ? String(u.deg(was.cond_value)) : was.cond_value) : "");
  const [acts, setActs] = useState(was.activities);
  const [manage, setManage] = useState(false); // adding and removing activities
  const weather = isWeather(cond), loose = acts.includes(UNCATEGORIZED), own = acts.filter((a) => a !== UNCATEGORIZED);
  const pick = (c: typeof cond) => { clear(); if (c === cond) return; setCond(c); const w = WEATHER.find((x) => x[0] === c); setValue(!w ? "" : c === was.cond && was.cond_value ? (isTemp(c) ? String(u.deg(was.cond_value)) : was.cond_value) : isTemp(c) ? String(u.deg(w[3])) : String(w[3])); };
  /** What is typed, back in °C. Left alone, it stays what it was. */
  const stored = () => (!weather ? was.cond_value : !isTemp(cond) ? value : cond === was.cond && was.cond_value && value === String(u.deg(was.cond_value)) ? was.cond_value : String(u.toC(num(value))));
  if (manage) return (
    <ActivityEdit activities={activities} notes={notes} done={() => setManage(false)} added={(a) => setActs([...own.filter((x) => x !== a), a])}
      removed={(a) => { if (own.includes(a)) setActs(own.length > 1 ? own.filter((x) => x !== a) : [UNCATEGORIZED]); }} />
  );
  const chip = (on: boolean, label: string, click: () => void) => <button key={label} type="button" aria-pressed={on} className={`chip !min-h-10 !py-1.5 ${on ? "chip-on" : ""}`} onClick={click}>{label}</button>;
  const byDays = item.amount.days_per_item != null, w = weather && Number.isFinite(num(value)) ? weatherText({ cond, cond_value: isTemp(cond) ? String(u.toC(num(value))) : value }, u).toLowerCase().replace("°f", "°F") : "";
  const says = [w && (cond === "rain" ? (byDays ? "for days with rain" : "when rain is likely") : byDays ? `for days ${w}` : `when it goes ${w}`), !weather && cond !== "always" && `on ${weatherText(was, u).toLowerCase()}`, own.length > 0 && `when you plan ${orList(own)}`].filter(Boolean).join(", ") || "on all trips";
  return (
    <Ask pending={pending} error={error} submit={() => save({ when: { cond, cond_value: stored(), activities: acts } })}>
      <div className="space-y-3 short:space-y-2">
        <fieldset>
          <legend className="h2 mb-1">Weather</legend>
          <Radio name="weather" on={cond === "always"} label={<>All trips <span className="text-muted">(whatever the weather)</span></>} click={() => pick("always")} />
          <Radio name="weather" on={weather} label="When it is cold, hot or rainy" click={() => { if (!weather) pick("cold"); }} />
          {weather && (
            <div className="space-y-2 pt-0.5">
              <div className="flex flex-wrap gap-2">{WEATHER.map(([c, l]) => chip(cond === c, l, () => pick(c)))}</div>
              <label className="flex items-center gap-2.5 font-semibold">{WEATHER.find((x) => x[0] === cond)![2]}<input className="input !min-h-11 short:!min-h-10 !w-[72px] !py-1 text-center" inputMode="decimal" value={value} onChange={(e) => { setValue(e.target.value); clear(); }} />{isTemp(cond) ? u.degree : "%"}</label>
            </div>
          )}
          {!isWeather(was.cond) && was.cond !== "always" && <Radio name="weather" on={cond === was.cond} label={weatherText(was, u)} click={() => { setCond(was.cond); clear(); }} />}
        </fieldset>
        <fieldset className="relative border-t border-line pt-2.5">
          <legend className="sr-only">Activities</legend>
          <div className="flex items-center justify-between gap-3"><h2 className="h2">Activities</h2><button type="button" className="lnk !min-h-9" onClick={() => setManage(true)}>Add or remove</button></div>
          <p className="mb-2 text-[15px] leading-snug text-muted">{loose ? <><b className="text-ink">{UNCATEGORIZED}.</b> Packed whatever you plan until you choose.</> : "Pack it only when you plan one of these"}</p>
          <div className="flex flex-wrap gap-2">
            {chip(!acts.length, "No activity", () => setActs([]))}
            {[...activities, ...own.filter((a) => !activities.includes(a))].map((a) => chip(own.includes(a), a, () => setActs(own.includes(a) ? own.filter((x) => x !== a) : [...own, a])))}
          </div>
        </fieldset>
        <p aria-live="polite" className="leading-snug"><b>Packed</b> {says}</p>
      </div>
    </Ask>
  );
}
