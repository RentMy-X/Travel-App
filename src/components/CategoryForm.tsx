"use client";

import { useState } from "react";
import { setItemCategory } from "@/app/actions";
import CategoryPick from "./CategoryPick";
import { Busy } from "./Spinner";
import { useWork } from "@/lib/useWork";
import { openFresh } from "@/lib/working";

/** Another category for an item on a trip (Jesse, Dec 30). */
export default function CategoryForm({ id, category, categories, own, back }: { id: number; category: string; categories: string[]; /** On the rider's own list too. */ own: boolean; back: string }) {
  const [value, setValue] = useState(category);
  const [error, setError] = useState("");
  const [pending, work] = useWork();
  const save = () => work(async () => { const r = await setItemCategory(id, value); if (r.error) return setError(r.error); openFresh(back); });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <CategoryPick categories={categories} value={value} onChange={(c) => { setValue(c); setError(""); }} />
      {own && <p className="muted">Your own list and other trips you have planned change too, except trips you have started packing for.</p>}
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <button className="btn w-full" disabled={pending || !value.trim()}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
    </form>
  );
}
