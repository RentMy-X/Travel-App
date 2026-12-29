"use client";

import { useState } from "react";
import { saveRule } from "@/app/actions";
import { StepButtons, useSteps } from "./Steps";
import { amountFor } from "@/lib/packing";
import type { ClothingRule } from "@/lib/types";
import { useWork } from "@/lib/useWork";
import { openFresh } from "@/lib/working";
import { useUnits } from "./UnitsProvider";

const num = (s: string) => parseFloat(s.replace(",", "."));
/** The amount to start with; the temperatures in °C. */
const WEATHER = [["cold", "Below", 12], ["hot", "Above", 25], ["rain", "Chance of rain from", 40]] as const;

const NO_DAYS = "Type how many days one lasts, for example 2 or 0.5.";
const isTemp = (c?: string | null) => c === "cold" || c === "hot";

/** A clothing amount in three short steps (Jesse, Dec 29: nothing below the edge): how much, when, and the smallest and largest amount. */
export default function ClothingForm({ rule, activities, remove }: { rule: ClothingRule | null; activities: string[]; remove?: React.ReactNode }) {
  const u = useUnits();
  const [name, setName] = useState(rule?.name ?? "");
  const [byDays, setByDays] = useState(!rule || rule.days_per_item != null);
  const [days, setDays] = useState(String(rule?.days_per_item ?? 1));
  const [fixed, setFixed] = useState(String(rule?.fixed || (byDays ? 0 : 1)));
  const [min, setMin] = useState(String(rule?.min_qty ?? 1));
  const [max, setMax] = useState(rule?.max_qty != null ? String(rule.max_qty) : "");
  const [cond, setCond] = useState<ClothingRule["cond"]>(rule?.cond ?? "always");
  const [value, setValue] = useState(isTemp(rule?.cond) && rule?.cond_value ? String(u.deg(rule.cond_value)) : rule?.cond_value ?? "");
  const [error, setError] = useState("");
  const [pending, work] = useWork();

  const { step, go, last } = useSteps(3, { pending, right: remove });
  const v = num(days), ok = v > 0;
  const more = (up: boolean) => setDays(String(!ok ? 1 : up ? (v >= 1 ? Math.floor(v) + 1 : Math.min(1, Math.round((v + 0.25) * 100) / 100)) : v > 1 ? Math.max(1, Math.ceil(v) - 1) : Math.max(0.25, Math.round((v - 0.25) * 100) / 100)));
  const now = { days_per_item: byDays ? (ok ? v : null) : null, fixed: byDays ? num(fixed) || 0 : num(fixed) || 0, min_qty: num(min) || 0, max_qty: max.trim() ? num(max) || null : null };
  const n = (d: number) => (byDays && !ok ? "–" : amountFor(now, d));
  const weather = cond === "cold" || cond === "hot" || cond === "rain";
  const pick = (c: ClothingRule["cond"], val: string) => { setCond(c); setValue(val); };
  const first = (c: "cold" | "hot" | "rain") => { const n = WEATHER.find((w) => w[0] === c)![2]; return String(isTemp(c) ? u.deg(n) : n); };
  /** What is typed, back in °C. Left alone, it stays what it was. */
  const inC = () => (cond === rule?.cond && rule.cond_value && value === String(u.deg(rule.cond_value)) ? rule.cond_value : String(u.toC(num(value))));
  const save = () => work(async () => {
    if (byDays && !ok) return setError(NO_DAYS);
    const r = await saveRule(Number(rule?.id ?? 0), { name, ...now, cond, cond_value: cond === "always" ? null : isTemp(cond) ? inC() : value.replace(",", ".") });
    if (r.error) return setError(r.error);
    openFresh("/settings/clothing");
  });
  const sq = "size-12 shrink-0 rounded-xl border border-line text-2xl";
  const radio = (on: boolean, label: string, click: () => void, sub?: string) => (
    <label className="flex min-h-12 cursor-pointer items-center gap-3.5 py-1.5 text-[17px] leading-snug">
      <input type="radio" name="cond" className="size-6 shrink-0 accent-sea" checked={on} onChange={click} />
      <span>{label}{sub && <span className="block text-[15px] text-muted">{sub}</span>}</span>
    </label>
  );
  const small = (label: string, val: string, set: (s: string) => void, hint?: string) => (
    <label className="flex-1"><span className="label">{label}</span><input className="input" inputMode="numeric" value={val} placeholder={hint} onChange={(e) => set(e.target.value)} /></label>
  );

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (last) save(); else if (byDays && !ok) setError(NO_DAYS); else { setError(""); go(step + 1); } }}>
      {step === 0 && (
        <>
          <label className="block"><span className="h2 mb-1.5 block">Clothing item</span><input className="input !text-[17px]" value={name} maxLength={60} placeholder="For example, golf shirts" onChange={(e) => { setName(e.target.value); setError(""); }} /></label>
          <section>
            <div className="mb-2.5 flex gap-2">
              <button type="button" aria-pressed={byDays} className={`chip ${byDays ? "chip-on" : ""}`} onClick={() => { setByDays(true); setFixed("0"); }}>By days</button>
              <button type="button" aria-pressed={!byDays} className={`chip ${byDays ? "" : "chip-on"}`} onClick={() => { setByDays(false); setFixed(String(rule?.fixed || 1)); }}>Same for every trip</button>
            </div>
            {byDays ? (
              <>
                <h2 className="h2">One lasts me</h2>
                <p className="mt-1 mb-2 text-[15px] leading-snug text-muted">For two a day, use 0.5.</p>
                <div className="flex items-center gap-3">
                  <button type="button" aria-label="Less" className={sq} onClick={() => more(false)}>−</button>
                  <input aria-label="Days one lasts" inputMode="decimal" className="input h-12 !w-24 text-center !text-2xl font-bold" value={days} onChange={(e) => { setDays(e.target.value); setError(""); }} />
                  <button type="button" aria-label="More" className={sq} onClick={() => more(true)}>＋</button>
                  <span className="text-[19px] font-semibold">{ok && v <= 1 ? "day" : "days"}</span>
                </div>
                <div className="mt-2.5 grid grid-cols-4 gap-2">
                  {([["0.5", "Half a day"], ["1", "1 day"], ["2", "2 days"], ["3", "3 days"]] as const).map(([x, l]) => <button key={x} type="button" className="min-h-11 rounded-xl border border-line px-1 text-[15px] font-semibold" onClick={() => setDays(x)}>{l}</button>)}
                </div>
              </>
            ) : <div className="flex">{small("How many for the whole trip", fixed, setFixed)}</div>}
          </section>
          <p aria-live="polite" className="leading-snug font-semibold">You will pack {n(7)} for 7 days, {n(3)} for 3 days.</p>
        </>
      )}

      {step === 1 && (
        <fieldset>
          <legend className="h2 mb-1">Pack it when</legend>
          {radio(cond === "always", "Always", () => pick("always", ""))}
          {radio(weather, "It is cold, hot or rainy", () => { if (!weather) pick("cold", first("cold")); }, "You choose how cold, hot or rainy")}
          {weather && (
            <div className="space-y-2.5 pb-2">
              <div className="flex flex-wrap gap-2">{([["cold", "Cold"], ["hot", "Hot"], ["rain", "Rainy"]] as const).map(([c, l]) => <button key={c} type="button" aria-pressed={cond === c} className={`chip ${cond === c ? "chip-on" : ""}`} onClick={() => pick(c, first(c))}>{l}</button>)}</div>
              <label className="flex items-center gap-2.5 font-semibold">{WEATHER.find((w) => w[0] === cond)![1]}<input className="input !w-20 text-center" value={value} onChange={(e) => { setValue(e.target.value); setError(""); }} />{isTemp(cond) ? u.degree : "%"}</label>
            </div>
          )}
          {radio(cond === "activity", "I plan a certain activity", () => { if (cond !== "activity") pick("activity", activities[0] ?? ""); })}
          {cond === "activity" && <div className="flex flex-wrap gap-2 pb-2">{[...new Set([...activities, value].filter(Boolean))].map((a) => <button key={a} type="button" aria-pressed={value === a} className={`chip ${value === a ? "chip-on" : ""}`} onClick={() => setValue(a)}>{a}</button>)}</div>}
          {(rule?.cond === "kind" || rule?.cond === "mode") && radio(cond === rule.cond, rule.cond === "kind" ? `${rule.cond_value} trips` : `Travelling by ${rule.cond_value}`, () => pick(rule.cond, rule.cond_value ?? ""))}
        </fieldset>
      )}

      {last && (
        <>
          <section aria-live="polite" className="rounded-2xl bg-sand p-4">
            <p className="text-[15px] text-muted">You will pack</p>
            <p className="mt-0.5 text-2xl leading-tight font-bold">{n(7)} for {weather && byDays ? "7 such days" : "a 7-day trip"}</p>
            <p className="text-[17px]">{n(3)} for {weather && byDays ? "3 such days" : "a 3-day trip"}</p>
          </section>
          <fieldset>
            <legend className="h2 mb-1.5">Smallest and largest amount <span className="text-base font-normal text-muted">Optional</span></legend>
            <div className="flex gap-2.5">{small("Smallest", min, setMin)}{small("Largest", max, setMax, "No limit")}{byDays && small("Extra on top", fixed, setFixed)}</div>
          </fieldset>
        </>
      )}

      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <StepButtons last={last} label="Save" pending={pending} disabled={!name.trim()} keep={rule ? save : undefined} />
    </form>
  );
}
