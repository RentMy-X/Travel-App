"use client";

import { useState } from "react";

/**
 * Category input that works on phones: tap one of the existing categories, or type a new one.
 * (The browser's own datalist dropdown is unreliable on Android.) With `name`, it also works in plain forms.
 */
export default function CategoryPicker({
  categories, value, onChange, name, defaultValue = "",
}: {
  categories: string[]; value?: string; onChange?: (v: string) => void; name?: string; defaultValue?: string;
}) {
  const [own, setOwn] = useState(defaultValue);
  const v = value ?? own;
  const set = (x: string) => { setOwn(x); onChange?.(x); };
  const q = v.trim().toLowerCase();
  const exact = categories.some((c) => c.toLowerCase() === q);
  const shown = q && !exact ? categories.filter((c) => c.toLowerCase().includes(q)) : categories;
  return (
    <div className="space-y-2">
      <input name={name} className="input" placeholder="Category: tap one below or type a new one" value={v} onChange={(e) => set(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {shown.map((c) => (
          <button key={c} type="button" className={`chip ${c.toLowerCase() === q ? "chip-on" : ""}`} onClick={() => set(c.toLowerCase() === q ? "" : c)}>
            {c}
          </button>
        ))}
        {q && !exact && <span className="chip border-dashed text-muted">＋ new: {v.trim()}</span>}
      </div>
    </div>
  );
}
