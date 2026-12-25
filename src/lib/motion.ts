"use client";

import { useSyncExternalStore } from "react";
import { haversineKm } from "./geo";

/**
 * Is the rider riding? (Jesse, Dec 25: never ask for tip details while in motion; ask after 10 minutes' standstill.)
 * GPS speed decides, not the motion sensor: an idling bike shakes the phone too. A phone only lets a web app measure
 * while it is open on the screen, so this runs then, and only while there are spots to ask about.
 */
export type Motion =
  | "off"
  | "checking" // just started: not known yet
  | "moving"
  | "still"
  | "unknown"; // no GPS: nothing says the rider is moving

/** Faster than walking (9 km/h, in m/s). */
const RIDING = 2.5;
/** This long without a sign of movement counts as standing still. */
const QUIET = 12_000;
/** No position at all by then: GPS isn't going to help. */
const NO_GPS = 25_000;
/** The app asks for details after this long at a standstill (Jesse, Dec 25). */
export const STOPPED = 10 * 60_000;
const MOVED = "tips-moved";

type Fix = { t: number; lat: number; lon: number; acc: number };
let state: Motion = "off";
let watch: number | null = null, timer: ReturnType<typeof setInterval> | null = null;
let fixes: Fix[] = [], started = 0, allowed = false;
let moved: number | null = null;

const subs = new Set<() => void>();
const set = (m: Motion) => { if (m !== state) { state = m; subs.forEach((f) => f()); } };
export const useMotion = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, (): Motion => "off");
export const motion = () => state;

/** When the rider was last seen riding; 0 = never. Kept on the phone, because the app is often closed in between. */
export function lastMoved(): number {
  if (moved == null) { try { moved = Number(localStorage.getItem(MOVED)) || 0; } catch { moved = 0; } }
  return moved;
}
function sawRiding(now: number) {
  // Written at most every 15 seconds.
  if (now - lastMoved() > 15_000 || state !== "moving") { try { localStorage.setItem(MOVED, String(now)); } catch { /* kept in memory */ } }
  moved = now;
  set("moving");
}
export const lastPlace = (): { lat: number; lon: number } | null => fixes[fixes.length - 1] ?? null;

const metres = (a: Fix, b: Fix) => haversineKm([a.lat, a.lon], [b.lat, b.lon]) * 1000;

/** Take in a position; true when it shows the rider riding. Also used for the position of a tap on "Add a tip". */
export function notePosition(c: GeolocationCoordinates): boolean {
  allowed = true;
  if (timer != null && watch == null) follow(); // GPS was only allowed just now
  const fix: Fix = { t: Date.now(), lat: c.latitude, lon: c.longitude, acc: c.accuracy };
  // Phones that don't give a speed: how far from an earlier position, less what both may be off.
  const from = fixes.find((f) => fix.t - f.t >= 5_000);
  const own = from ? (metres(from, fix) - from.acc - fix.acc) / ((fix.t - from.t) / 1000) : 0;
  const riding = (c.accuracy <= 100 && (c.speed ?? 0) >= RIDING) || own >= RIDING;
  fixes = [...fixes.filter((f) => fix.t - f.t <= 30_000), fix];
  if (riding) sawRiding(fix.t);
  return riding;
}

function look() {
  const now = Date.now(), last = fixes[fixes.length - 1];
  // GPS lost for 10 minutes with the app open: most likely indoors.
  if (state === "moving" && now - lastMoved() >= STOPPED) return set("unknown");
  if (!last || last.t < started) { if (now - started >= NO_GPS && state !== "moving") set("unknown"); return; }
  // Still needs a newer position than the last sign of riding: losing GPS on the road is not standing still.
  if (now - Math.max(lastMoved(), started) >= QUIET && last.t > lastMoved()) set("still");
}

/** Start watching. The phone must have allowed GPS before: opening the app may never bring up the permission question. */
export async function startMotion() {
  if (watch != null || timer != null) return;
  started = Date.now(); fixes = [];
  set("checking");
  timer = setInterval(look, 1000);
  if (!allowed) {
    try { allowed = (await navigator.permissions.query({ name: "geolocation" })).state === "granted"; } catch { /* older phones can't say */ }
  }
  if (timer == null || watch != null) return; // stopped meanwhile
  if (!allowed || !navigator.geolocation) return set("unknown");
  follow();
}
function follow() {
  watch = navigator.geolocation.watchPosition((p) => notePosition(p.coords), (e) => { if (e.code === e.PERMISSION_DENIED) { allowed = false; set("unknown"); } }, { enableHighAccuracy: true, maximumAge: 0 });
}
export function stopMotion() {
  if (watch != null) navigator.geolocation.clearWatch(watch);
  if (timer != null) clearInterval(timer);
  watch = null; timer = null;
  set("off");
}
