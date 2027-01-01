"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { mapPictures } from "./mapPictures";
import { MapLoading } from "./Spinner";

/** As long as a picture of the map is asked for again and again (mapPictures). */
const GIVE_UP_MS = 45_000;

/** A small map with one spot in the middle. It says that it's loading until its pictures are there: without them it's only a gray box (Jesse, Jan 1). */
export default function SpotMap({ lat, lon }: { lat: number; lon: number }) {
  const ref = useRef<HTMLDivElement>(null), [state, setState] = useState<"loading" | "there" | "failed">("loading");
  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, { scrollWheelZoom: false }).setView([lat, lon], 14);
    setState("loading");
    // A picture that failed is asked for again, so look at the pictures themselves and not at Leaflet's "load".
    const have = () => [...map.getContainer().querySelectorAll<HTMLImageElement>("img.leaflet-tile")].map((i) => i.complete && i.naturalWidth > 0);
    mapPictures().on("tileload", () => { if (have().every(Boolean)) setState("there"); }).addTo(map);
    const end = setTimeout(() => setState((s) => (s !== "loading" ? s : have().some(Boolean) ? "there" : "failed")), GIVE_UP_MS);
    const icon = L.divIcon({ className: "", html: `<div style="width:20px;height:20px;border-radius:50%;background:#ea580c;border:3px solid white;box-shadow:0 0 3px #0008"></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });
    L.marker([lat, lon], { icon }).addTo(map);
    return () => { clearTimeout(end); map.remove(); };
  }, [lat, lon]);
  return (
    <div className="relative isolate z-0 h-48 overflow-hidden rounded-[14px] bg-line">
      <div ref={ref} className="h-full" />
      {state === "loading" && <MapLoading className="absolute inset-0 z-[1000]" />}
      {state === "failed" && <p role="status" className="absolute inset-0 z-[1000] flex items-center justify-center bg-line px-4 text-center text-[15px] font-semibold text-muted">The map couldn&apos;t be loaded.</p>}
    </div>
  );
}
