"use client";

import { useSyncExternalStore } from "react";
import type { Tip } from "./tips";

/**
 * Tips on their way from the phone to the app. Every tip is kept on the phone first and sent from here, so a tip added
 * without signal is never lost: it is sent when there is signal again and the app is open.
 */
export type TipInput = Pick<Tip, "client_id" | "lat" | "lon" | "accuracy_m" | "source" | "place" | "type" | "fuel_status" | "note" | "spotted_at" | "radius_m"> & {
  station?: boolean; // the rider chose the station, or it was found before
  photo?: string | null; // a new photo (data URL), null = take it off, missing = leave as it is
  deleted?: boolean;
};
export type LocalTip = TipInput & { rev: number; failed?: string };

const DB = "tips", STORE = "waiting";
let db: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  return (db ??= new Promise((ok) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "client_id" });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch { ok(null); } // private mode: kept in memory only
  }));
}
/** One read or write; resolves when it is really on the phone. False when the phone wouldn't keep it. */
async function disk<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<{ ok: boolean; value?: T }> {
  const d = await open();
  if (!d) return { ok: false };
  return new Promise((done) => {
    try {
      const tx = d.transaction(STORE, mode), req = run(tx.objectStore(STORE));
      tx.oncomplete = () => done({ ok: true, value: req.result });
      tx.onerror = tx.onabort = () => done({ ok: false });
    } catch { done({ ok: false }); }
  });
}

let list: LocalTip[] = [];
const NONE: LocalTip[] = [];
const subs = new Set<() => void>();
const show = (l: LocalTip[]) => { list = l; subs.forEach((f) => f()); };
export const useWaitingTips = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => list, () => NONE);

export const waitingTip = (id: string) => list.find((t) => t.client_id === id);

let loaded: Promise<void> | null = null;
export function loadWaiting(): Promise<void> {
  return (loaded ??= disk<LocalTip[]>("readonly", (s) => s.getAll()).then((r) => {
    const have = new Set(list.map((t) => t.client_id));
    show([...list, ...(r.value ?? []).filter((t) => !have.has(t.client_id))]);
  }));
}

/** crypto.randomUUID needs a newer phone than the rest of the app. */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Keep a tip on the phone and start sending it. `kept`: false when the phone has no room for it, so it only lives until the app closes. */
export async function keepTip(t: TipInput): Promise<{ kept: boolean }> {
  await loadWaiting();
  const old = list.find((x) => x.client_id === t.client_id);
  // A photo that wasn't sent yet must not get lost when only the text changes.
  const tip: LocalTip = { ...t, photo: t.photo === undefined ? old?.photo : t.photo, rev: Date.now() + Math.random() };
  show([tip, ...list.filter((x) => x.client_id !== t.client_id)]);
  const { ok } = await disk("readwrite", (s) => s.put(tip));
  return { kept: ok };
}

let sending: Promise<number> | null = null;
/** Send everything that waits. Returns how many arrived. */
export function sendTips(): Promise<number> {
  return (sending ??= (async () => {
    await loadWaiting();
    let sent = 0;
    const tried = new Set<number>();
    for (;;) {
      const t = list.find((x) => !x.failed && !tried.has(x.rev));
      if (!t) break;
      tried.add(t.rev);
      let failed: string | undefined;
      try {
        const { rev: _rev, failed: _failed, ...body } = t;
        const r = await fetch("/api/tips", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
        if (r.redirected) break; // the passcode is asked again: keep it until the rider is in
        if (r.status === 400) failed = ((await r.json()) as { error: string }).error;
        else if (!r.ok) continue;
      } catch { break; } // no signal
      const now = list.find((x) => x.client_id === t.client_id);
      if (now?.rev !== t.rev) continue; // changed while it was being sent: goes again
      if (failed) {
        const f = { ...t, failed };
        show(list.map((x) => (x.client_id === t.client_id ? f : x)));
        await disk("readwrite", (s) => s.put(f));
        continue;
      }
      show(list.filter((x) => x.client_id !== t.client_id));
      await disk("readwrite", (s) => s.delete(t.client_id));
      sent++;
    }
    return sent;
  })().finally(() => { sending = null; }));
}
