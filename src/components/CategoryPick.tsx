"use client";

import { useState } from "react";

/** The categories as buttons to choose from, or a new one to type. */
export default function CategoryPick({ categories, value, onChange }: { categories: string[]; value: string; onChange: (c: string) => void }) {
  const [own, setOwn] = useState(false); // typing a new category
  const cats = own || !value || categories.includes(value) ? categories : [...categories, value];
  const chip = (on: boolean, label: string, click: () => void) => <button key={label} type="button" aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`} onClick={click}>{label}</button>;
  return (
    <fieldset>
      <legend className="h2 mb-2">Which category is it?</legend>
      <div className="flex flex-wrap gap-2">
        {cats.map((c) => chip(!own && value === c, c, () => { setOwn(false); onChange(c); }))}
        {chip(own, "New category", () => { setOwn(!own); onChange(""); })}
      </div>
      {own && <input className="input mt-2" aria-label="New category" placeholder="Name of the new category" maxLength={40} value={value} onChange={(e) => onChange(e.target.value)} />}
    </fieldset>
  );
}
