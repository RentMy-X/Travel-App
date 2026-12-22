"use client";

import { useSyncExternalStore } from "react";
import { geoLink, googleCheck, googleParts, googleTo, wazeTo, type NavPoint } from "@/lib/nav";

/**
 * Navigation buttons (Jesse, Dec 22): the phone decides which app opens. On Android a geo: link brings up the phone's
 * own choice (Google Maps, Waze or the default). iPhones don't offer that for geo: links, so there we show both apps.
 */
const isApple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && "ontouchend" in document;
const useApple = () => useSyncExternalStore(() => () => {}, isApple, () => false);

/** A riding day with its stops: Google Maps directions (in parts of at most 3 stops, which is what a phone accepts). */
export function NavigateDay({ points }: { points: NavPoint[] }) {
  const parts = googleParts(points);
  return (
    <div className="space-y-1">
      {parts.map((p, i) => (
        <a key={i} href={p.url} target="_blank" rel="noreferrer" className="btn-ghost btn-small block text-center">
          🧭 Open day in Google Maps{parts.length > 1 ? `: part ${i + 1} of ${parts.length}, to ${p.to}` : ""}
        </a>
      ))}
      {parts.length > 1 && <p className="muted text-xs">Google Maps takes at most 3 stops in between on a phone, so the day is split. Open the next part when you reach the end of one.</p>}
    </div>
  );
}

/** One place (a fuel stop or a day's end): Navigate, plus "Check on Google Maps" for fuel stops (open or not). */
export function NavigateTo({ place, label, check }: { place: { lat: number; lon: number }; label: string; check?: { name: string; brand?: string } }) {
  const apple = useApple();
  return (
    <span className="flex flex-col items-end gap-1">
      {apple ? (
        <span className="flex gap-2">
          <a href={googleTo(place)} target="_blank" rel="noreferrer" className="btn-ghost btn-small">Google Maps</a>
          <a href={wazeTo(place)} target="_blank" rel="noreferrer" className="btn-ghost btn-small">Waze</a>
        </span>
      ) : (
        <a href={geoLink(place, label)} className="btn-ghost btn-small">🧭 Navigate</a>
      )}
      {check && <a href={googleCheck({ ...place, ...check })} target="_blank" rel="noreferrer" className="text-xs text-sea underline">Check on Google Maps</a>}
    </span>
  );
}
