"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { FuelStop } from "@/lib/types";

type TipPin = { lat: number; lon: number; label: string };
const NONE: TipPin[] = [];

export default function RouteMap({ line, stops, tips = NONE }: { tips?: TipPin[]; line: [number, number][]; stops: FuelStop[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || line.length < 2) return;
    const map = L.map(ref.current, { scrollWheelZoom: false });
    L.tileLayer("/api/tile/{z}/{x}/{y}", { maxZoom: 18, attribution: "© OpenStreetMap contributors, © Geoapify" }).addTo(map);
    const route = L.polyline(line, { color: "#ea580c", weight: 4 }).addTo(map);
    const dot = (color: string) => L.divIcon({ className: "", html: `<div style="width:16px;height:16px;border-radius:50%;background:${color};border:3px solid white;box-shadow:0 0 2px #0006"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
    L.marker(line[0], { icon: dot("#111111") }).addTo(map).bindPopup("Start");
    L.marker(line[line.length - 1], { icon: dot("#111111") }).addTo(map).bindPopup("Destination");
    stops.forEach((s) => L.marker([s.lat, s.lon], { icon: dot(s.warn ? "#b42318" : "#facc15") }).addTo(map).bindPopup(`${s.km} km · ${s.name}`));
    const pin = L.divIcon({ className: "", html: `<div style="width:14px;height:14px;border-radius:50%;background:white;border:4px solid #ea580c;box-shadow:0 0 2px #0006"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] });
    tips.forEach((t) => L.marker([t.lat, t.lon], { icon: pin }).addTo(map).bindPopup(t.label));
    map.fitBounds(route.getBounds(), { padding: [20, 20] });
    return () => { map.remove(); };
  }, [line, stops, tips]);
  return <div ref={ref} className="relative isolate z-0 h-56 overflow-hidden bg-line" />;
}
