"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/** A small map with one spot in the middle. */
export default function SpotMap({ lat, lon }: { lat: number; lon: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, { scrollWheelZoom: false }).setView([lat, lon], 14);
    L.tileLayer("/api/tile/{z}/{x}/{y}", { maxZoom: 18, attribution: "© OpenStreetMap contributors, © Geoapify" }).addTo(map);
    const icon = L.divIcon({ className: "", html: `<div style="width:20px;height:20px;border-radius:50%;background:#ea580c;border:3px solid white;box-shadow:0 0 3px #0008"></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });
    L.marker([lat, lon], { icon }).addTo(map);
    return () => { map.remove(); };
  }, [lat, lon]);
  return <div ref={ref} className="relative isolate z-0 h-48 overflow-hidden rounded-[14px] bg-line" />;
}
