"use client";

import { Busy } from "./Spinner";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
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

/** A search changes nothing, so one that gets no answer (a moment without signal) is tried once more by itself. */
const ask = (q: string, at: [number, number] | null) => searchPlaces(q, at).catch(async () => { await new Promise((r) => setTimeout(r, 1000)); return searchPlaces(q, at); });

const head = (p: Place) => p.name.split(",")[0].trim();

/** What each search on a screen still waits for ("choose Oudtshoorn"), by its own key, for the line above Next or Save. */
export function useTodos() {
  const [todos, setTodos] = useState<Record<string, string | null>>({});
  const onTodo = useCallback((key: string, t: string | null) => setTodos((o) => ((o[key] ?? null) === t ? o : { ...o, [key]: t })), []);
  return [todos, onTodo] as const;
}

/**
 * Search OpenStreetMap for a town, suburb (the rider may, the app itself names cities only: lib/cities.ts), small place or place to stay, and pick one.
 * A result is only filled in once the rider chooses it: a rider took the only one found for the place itself and got stuck (Jesse, Dec 29).
 * `onTodo` says what the search still waits for, so that the screen can say it by its main button; null when it waits for nothing.
 */
export default function PlacePicker({
  label, value, onChange, recent = [], onRemove, onTodo,
}: {
  label: string; value: Place | null; onChange: (p: Place | null) => void; recent?: Place[]; onRemove?: () => void; onTodo?: (todo: string | null) => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Place[] | null>(null);
  const [asked, setAsked] = useState<string | null>(null); // what was last searched for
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

  const one = !!hits?.length && hits.every((p) => head(p) === head(hits[0]));
  const todo = value ? null
    : pickOnMap ? "choose the place on the map"
    : hits?.length ? (hits.length === 1 ? `choose ${head(hits[0])}` : `choose the right ${one ? head(hits[0]) : "place"}`)
    : q.trim().length < 2 ? null
    : q === asked ? "choose a place" : "tap Find";
  const tell = useRef(onTodo);
  useEffect(() => { tell.current = onTodo; });
  useEffect(() => { tell.current?.(todo); }, [todo]);
  useEffect(() => () => tell.current?.(null), []);

  // The results must not stay hidden behind the bar at the bottom.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (hits?.length) list.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [hits]);
  const choose = (p: Place) => { onChange(p); setHits(null); setQ(""); setAsked(null); };

  const search = () => {
    setAsked(q); setHits(null); setErr(null);
    start(async () => {
      try {
        const r = await ask(q, await whereAmI());
        setHits(r.places);
        setErr(r.error ? `Search failed (${r.error}). Try again.` : r.places.length ? null : "Nothing found. Try adding the province, e.g. \"Kameel, North West\", or pick it on the map.");
      } catch {
        setErr("Search didn't go through. Check your connection and try again.");
      }
    });
  };

  if (value) {
    return (
      <div>
        <span className="label">{label}</span>
        <div className="flex items-center gap-2 rounded-xl border border-sea bg-sand px-3 py-3">
          <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#15803d] text-white">
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4.5 4.5L19 7" /></svg>
          </span>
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
          onChange={(e) => { setQ(e.target.value); setHits(null); setErr(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (pending || q.trim().length < 2) return; e.currentTarget.blur(); search(); } }}
        />
        <button type="button" className="btn-ghost" onClick={search} disabled={pending || q.trim().length < 2}>
          {pending ? <Busy>Finding</Busy> : "Find"}
        </button>
        <button type="button" className="btn-ghost px-3" onClick={() => setPickOnMap(!pickOnMap)} aria-label="Pick on the map" title="Pick on the map">📍</button>
        {onRemove && <button type="button" className="px-1 text-muted" onClick={onRemove} aria-label="Remove">✕</button>}
      </div>
      {!hits && !pending && recent.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {recent.map((p) => (
            <button key={p.name} type="button" className="chip" onClick={() => onChange(p)}>🕘 {p.name}</button>
          ))}
        </div>
      )}
      {err && <p className="mt-2 text-sm text-alert">{err}</p>}
      {hits && hits.length > 0 && !pickOnMap && (
        <div ref={list} role="group" aria-label={hits.length === 1 ? "Tap to choose this place" : "Tap the right place"} className="mt-2 scroll-mb-44 overflow-hidden rounded-[14px] border-2 border-sea bg-white">
          <p className="bg-sand px-3 py-2.5 font-bold">{hits.length === 1 ? "Tap to choose this place" : "Tap the right place"}</p>
          {hits.map((p, i) => {
            const rest = p.name.split(",").slice(1).join(",").trim();
            return (
              <button key={i} type="button" className="flex w-full items-center gap-3 border-t border-line px-3 py-2.5 text-left active:bg-sand" onClick={() => choose(p)}>
                <span className="min-w-0 flex-1"><span className="block text-[17px] leading-snug font-semibold break-words">{head(p)}</span>{rest && <span className="block text-[15px] leading-snug text-muted">{rest}</span>}</span>
                <span className="shrink-0 rounded-xl border-[1.5px] border-sea px-3.5 py-2 font-bold text-sea-dark">Choose</span>
              </button>
            );
          })}
        </div>
      )}
      {!pickOnMap && <button type="button" className="mt-1 lnk" onClick={() => setPickOnMap(true)}>{hits?.length ? "Not here?" : "Can't find it?"} Pick it on the map</button>}
      {wait && <MapLoading className="mt-2 h-72 rounded-xl" />}
      {pickOnMap && !wait && (
        <MapPick typed={q} area={area} found={found} here={near ?? null}
          onPick={(p) => { setPickOnMap(false); choose(p); }} onCancel={() => setPickOnMap(false)} />
      )}
    </div>
  );
}
