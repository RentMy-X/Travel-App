"use client";

import { Busy } from "./Spinner";

import { useEffect, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { MapLoading } from "./Spinner";
import { searchPlaces } from "@/app/actions";
import type { Place } from "@/lib/types";
import { usePickArea } from "./PickArea";

// Where the phone is, for listing the closest places first. Asked once per visit; null if the rider says no.
let here: Promise<[number, number] | null> | null = null;
function whereAmI(): Promise<[number, number] | null> {
  if (!here) {
    here = new Promise((ok) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) return ok(null);
      navigator.geolocation.getCurrentPosition((p) => ok([p.coords.latitude, p.coords.longitude]), () => ok(null),
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 30 * 60_000 });
    });
    here.then((p) => { if (!p) setTimeout(() => { here = null; }, 60_000); });
  }
  return here;
}

/** The same, or else roughly where the internet connection is. */
const roughly = async () => (await whereAmI()) ?? ((await fetch("/api/here", { signal: AbortSignal.timeout(6000) }).then((r) => r.json()).catch(() => null)) as { at?: [number, number] | null } | null)?.at ?? null;

const MapPick = dynamic(() => import("./MapPick"), { ssr: false, loading: () => <MapLoading className="mt-2 h-72 rounded-xl" /> });

/** Search OpenStreetMap for a town, suburb (the rider may, the app itself names cities only: lib/cities.ts), small place or place to stay, and pick one. */
export default function PlacePicker({
  label, value, onChange, recent = [], onRemove,
}: {
  label: string; value: Place | null; onChange: (p: Place | null) => void; recent?: Place[]; onRemove?: () => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Place[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [pickOnMap, setPickOnMap] = useState(false);
  const area = usePickArea(), found = hits?.[0] ? [hits[0].lat, hits[0].lon] as [number, number] : null;
  // Only a map with nothing else to open on needs to know where the rider is; undefined until that is known.
  const [near, setNear] = useState<[number, number] | null | undefined>(undefined);
  const lost = !area.line && !found && !area.places?.some(Boolean), wait = pickOnMap && lost && near === undefined;
  useEffect(() => {
    if (!wait) return;
    let live = true;
    roughly().then((p) => { if (live) setNear(p); });
    return () => { live = false; };
  }, [wait]);

  const search = () =>
    start(async () => {
      try {
        const r = await searchPlaces(q, await whereAmI());
        setHits(r.places);
        setErr(r.error ? `Search failed (${r.error}). Try again.` : r.places.length ? null : "Nothing found. Try adding the province, e.g. \"Kameel, North West\", or pick it on the map.");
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
          <button type="button" className="lnk" onClick={() => { onChange(null); setHits(null); }}>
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
          placeholder="Town, suburb, farm or camp site"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }}
        />
        <button type="button" className="btn-ghost" onClick={search} disabled={pending || q.trim().length < 2}>
          {pending ? <Busy>Finding</Busy> : "Find"}
        </button>
        <button type="button" className="btn-ghost px-3" onClick={() => setPickOnMap(!pickOnMap)} aria-label="Pick on the map" title="Pick on the map">📍</button>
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
      {!pickOnMap && <button type="button" className="mt-1 lnk" onClick={() => setPickOnMap(true)}>Can&apos;t find it? Pick it on the map</button>}
      {wait && <MapLoading className="mt-2 h-72 rounded-xl" />}
      {pickOnMap && !wait && (
        <MapPick typed={q} area={area} found={found} here={near ?? null}
          onPick={(p) => { onChange(p); setPickOnMap(false); setHits(null); setQ(""); }} onCancel={() => setPickOnMap(false)} />
      )}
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
