"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { FuelStop } from "@/lib/types";

export default function RouteMap({ line, stops }: { line: [number, number][]; stops: FuelStop[] }) {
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
    map.fitBounds(route.getBounds(), { padding: [20, 20] });
    return () => { map.remove(); };
  }, [line, stops]);
  return <div ref={ref} className="relative isolate z-0 h-72 overflow-hidden rounded-xl border border-line" />;
}
