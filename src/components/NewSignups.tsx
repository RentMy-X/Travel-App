"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Sign-ups that came in since this phone last showed the Sign-ups page (Jesse, Dec 30: the label must go away once you've looked). The phone
 * remembers the highest number it has shown, so another browser with the same login doesn't clear the label here. `ids`: all sign-ups.
 */
const KEY = "signups-seen";
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; /* private mode */ } };
const save = (ids: number[]) => { try { localStorage.setItem(KEY, String(Math.max(Number(read()) || 0, ...ids))); } catch { /* private mode */ } };
const listen = (change: () => void) => { addEventListener("storage", change); return () => removeEventListener("storage", change); };

function useUnseen(ids: number[]) {
  const seen = useSyncExternalStore(listen, read, () => null);
  // A phone that never kept a number starts counting from here: everything until now is old.
  useEffect(() => { if (read() === null) save(ids); }, [ids]);
  return seen === null ? 0 : ids.filter((id) => id > Number(seen)).length;
}

/** On the Sign-ups page: now they are seen. */
export function SignupsSeen({ ids }: { ids: number[] }) {
  useEffect(() => save(ids), [ids]);
  return null;
}
/** Beside Sign-ups on the Admin page. */
export function NewSignups({ ids, children }: { ids: number[]; children: React.ReactNode }) {
  const n = useUnseen(ids);
  return n ? <span className="tag">{n} new</span> : children;
}
/** Below "Admin page" in My Settings. */
export function AdminLine({ ids, tips, riders }: { ids: number[]; tips: number; riders: number }) {
  const n = useUnseen(ids), s = (x: number, one: string) => `${x} ${one}${x === 1 ? "" : "s"}`;
  return <>{n ? `${s(n, "new sign-up")}, ` : ""}{tips ? `${s(tips, "tip")} to check` : n ? "no tips to check" : "No tips to check"}, {s(riders, "rider")}</>;
}
