"use client";

import { useSyncExternalStore } from "react";

// Days being planned right now, so every part of the page can show it and nothing plans a day twice.
const busy = new Set<number>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function useLegBusy(id: number): boolean {
  return useSyncExternalStore(subscribe, () => busy.has(id), () => false);
}

/** Plan one day's fuel. Always settles: with nothing, or with an error to show. */
export async function planLeg(id: number, wait = false): Promise<{ error?: string }> {
  // A day already being planned: with wait, plan it again once that is done (its end may have changed meanwhile).
  if (busy.has(id) && !wait) return {};
  while (busy.has(id)) await new Promise((r) => setTimeout(r, 500));
  busy.add(id); emit();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 200_000);
  try {
    const r = await fetch(`/api/legs/${id}/plan`, { method: "POST", signal: ctl.signal });
    if (!r.ok) return { error: `Fuel planning failed (server error ${r.status}).` };
    return (await r.json()) as { error?: string };
  } catch {
    return { error: ctl.signal.aborted ? "Fuel planning took too long." : "Fuel planning didn't go through (no connection?)." };
  } finally {
    clearTimeout(timer);
    busy.delete(id); emit();
  }
}

export function repairNames(id: number): void {
  fetch(`/api/legs/${id}/names`, { method: "POST" }).catch(() => {});
}
