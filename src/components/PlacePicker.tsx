"use client";

import { Busy } from "./Spinner";

import { useState, useTransition } from "react";
import { searchPlaces } from "@/app/actions";
import type { Place } from "@/lib/types";

/** Search OpenStreetMap for a town, small place or place to stay, and pick one. */
export default function PlacePicker({
  label, value, onChange, recent = [], onRemove,
}: {
  label: string; value: Place | null; onChange: (p: Place | null) => void; recent?: Place[]; onRemove?: () => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Place[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const search = () =>
    start(async () => {
      try {
        const r = await searchPlaces(q);
        setHits(r.places);
        setErr(r.error ? `Search failed (${r.error}). Try again.` : r.places.length ? null : "Nothing found. Try adding the town or country.");
      } catch {
        // Usually the app was updated while this page was open: a reload fixes it.
        setErr("Search didn't go through. Reload the page and try again.");
      }
    });

  if (value) {
    return (
      <div>
        <span className="label">{label}</span>
        <div className="flex items-center gap-2 rounded-xl border border-sea bg-sand px-3 py-3">
          <span className="min-w-0 flex-1 truncate">{value.name}</span>
          <button type="button" className="text-sm text-sea underline" onClick={() => { onChange(null); setHits(null); }}>
            Change
          </button>
          {onRemove && <button type="button" className="px-1 text-muted" onClick={onRemove} aria-label="Remove">✕</button>}
        </div>
      </div>
    );
  }

  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex gap-2">
        <input
          className="input"
          value={q}
          placeholder="Town, farm, camp site or resort"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }}
        />
        <button type="button" className="btn-ghost" onClick={search} disabled={pending || q.trim().length < 2}>
          {pending ? <Busy>Finding</Busy> : "Find"}
        </button>
        {onRemove && <button type="button" className="px-1 text-muted" onClick={onRemove} aria-label="Remove">✕</button>}
      </div>
      {!hits && recent.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {recent.map((p) => (
            <button key={p.name} type="button" className="chip" onClick={() => onChange(p)}>🕘 {p.name}</button>
          ))}
        </div>
      )}
      {err && <p className="mt-2 text-sm text-alert">{err}</p>}
      {hits && hits.length > 0 && (
        <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {hits.map((p, i) => (
            <li key={i}>
              <button type="button" className="w-full px-3 py-3 text-left active:bg-sand" onClick={() => { onChange(p); setHits(null); setQ(""); }}>
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
