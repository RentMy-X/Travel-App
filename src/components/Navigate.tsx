"use client";

import { useSyncExternalStore } from "react";
import Icon from "./Icon";
import { geoLink, googleParts, googleTo, wazeTo, type NavPoint } from "@/lib/nav";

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
    <div className="flex flex-col items-start">
      {parts.map((p, i) => (
        <a key={i} href={p.url} target="_blank" rel="noreferrer" className="lnk">
          Open in Google Maps{parts.length > 1 ? `: part ${i + 1} of ${parts.length}, to ${p.to.replace("⛽ ", "")}` : ""}
        </a>
      ))}
      {parts.length > 1 && <p className="muted">Google Maps takes at most 3 stops in between on a phone. Open the next part when you reach the end of one.</p>}
    </div>
  );
}

type To = { place: { lat: number; lon: number }; label: string };

/** Navigate to one place, as a small square button in a list. On an iPhone both apps are offered. */
export function NavigateIcon({ place, label }: To) {
  const apple = useApple();
  const box = "flex h-12 min-w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-white px-2 text-sm font-semibold active:bg-sand";
  return apple ? (
    <span className="flex gap-1.5">
      <a href={googleTo(place)} target="_blank" rel="noreferrer" aria-label={`Google Maps to ${label}`} className={box}>Google</a>
      <a href={wazeTo(place)} target="_blank" rel="noreferrer" aria-label={`Waze to ${label}`} className={box}>Waze</a>
    </span>
  ) : <a href={geoLink(place, label)} aria-label={`Navigate to ${label}`} className={box}><Icon name="nav" size={20} /></a>;
}

/** The big Navigate button of a screen. */
export function NavigateBig({ place, label, className = "btn w-full" }: To & { className?: string }) {
  const apple = useApple();
  return apple ? (
    <span className="grid grid-cols-2 gap-2">
      <a href={googleTo(place)} target="_blank" rel="noreferrer" className={className}>Google Maps</a>
      <a href={wazeTo(place)} target="_blank" rel="noreferrer" className={className}>Waze</a>
    </span>
  ) : <a href={geoLink(place, label)} className={className}><Icon name="nav" size={24} />Navigate</a>;
}
