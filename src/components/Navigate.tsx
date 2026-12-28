"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import Icon from "./Icon";
import { geoLink, googleParts, googleTo, OTHER_APPS, wazeTo, type NavPoint } from "@/lib/nav";

/**
 * Navigation buttons (Jesse, Dec 22): the phone decides which app opens. On Android a geo: link brings up the phone's
 * own choice (Google Maps, Waze or the default). iPhones don't offer that for geo: links, so there we show both apps.
 * A computer does nothing at all with a geo: link, so everything else gets Google Maps in a new tab (Jesse, Dec 28).
 */
type Device = "android" | "apple" | "other";
const device = (): Device => /Android/.test(navigator.userAgent) ? "android"
  : /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && "ontouchend" in document ? "apple" : "other";
const useDevice = () => useSyncExternalStore<Device>(() => () => {}, device, () => "other");
/** Where the one button goes, on everything but an iPhone. */
const oneLink = (d: Device, { place, label }: To) => (d === "android" ? { href: geoLink(place, label) } : { href: googleTo(place), target: "_blank", rel: "noreferrer" });

/** A riding day with its stops: Google Maps directions (in parts of at most 3 stops, which is what a phone accepts). */
export function NavigateDay({ points, timing = false }: { points: NavPoint[]; timing?: boolean }) {
  if (!OTHER_APPS) return timing && <p className="text-right text-sm leading-snug text-balance text-muted">Riding times are an estimate. Check your navigation app to confirm timing.</p>;
  const parts = googleParts(points);
  // On a screen with riding times, the link says why to look there (Jesse, Dec 27). It opens the same day in Google Maps.
  if (timing && parts.length === 1) return (
    <a href={parts[0].url} target="_blank" rel="noreferrer" className="flex min-h-11 flex-col justify-center text-right text-sm leading-snug text-muted">
      Riding times are an estimate. <span className="font-semibold text-sea-dark">Check Google Maps</span>
    </a>
  );
  return (
    <div className="flex flex-col items-start">
      {timing && <p className="muted">Riding times are an estimate. Check your navigation app:</p>}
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

const box = "flex h-12 min-w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-white px-2 text-sm font-semibold active:bg-sand";

/** Opens a part of the day's road on our own map, zoomed in (Jesse, Dec 28). */
export const StretchIcon = ({ href, label }: { href: string; label: string }) => <Link href={href} aria-label={`Show ${label} on the map`} className={box}><Icon name="map" size={20} /></Link>;

/** Navigate to one place, as a small square button in a list. On an iPhone both apps are offered. */
export function NavigateIcon({ place, label }: To) {
  const on = useDevice();
  if (!OTHER_APPS) return null;
  return on === "apple" ? (
    <span className="flex gap-1.5">
      <a href={googleTo(place)} target="_blank" rel="noreferrer" aria-label={`Google Maps to ${label}`} className={box}>Google</a>
      <a href={wazeTo(place)} target="_blank" rel="noreferrer" aria-label={`Waze to ${label}`} className={box}>Waze</a>
    </span>
  ) : <a {...oneLink(on, { place, label })} aria-label={`Navigate to ${label}`} className={box}><Icon name="nav" size={20} /></a>;
}

/** The big Navigate button of a screen. `url`: Google Maps past spots on the way, for a road that no app would take by itself. */
export function NavigateBig({ place, label, className = "btn w-full", url }: To & { className?: string; url?: string | null }) {
  const on = useDevice();
  if (!OTHER_APPS) return null;
  if (url) return <a href={url} target="_blank" rel="noreferrer" className={className}><Icon name="nav" size={24} />Navigate</a>;
  return on === "apple" ? (
    <span className="grid grid-cols-2 gap-2">
      <a href={googleTo(place)} target="_blank" rel="noreferrer" className={className}>Google Maps</a>
      <a href={wazeTo(place)} target="_blank" rel="noreferrer" className={className}>Waze</a>
    </span>
  ) : <a {...oneLink(on, { place, label })} className={className}><Icon name="nav" size={24} />Navigate</a>;
}
