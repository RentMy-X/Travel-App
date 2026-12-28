"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { mapPictures } from "./mapPictures";
import type { FuelStop } from "@/lib/types";
import { useUnits } from "./UnitsProvider";

const dot = (color: string) => L.divIcon({ className: "", html: `<div style="width:16px;height:16px;border-radius:50%;background:${color};border:3px solid white;box-shadow:0 0 2px #0006"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });

/** A map zoomed in on one part of the day's road, orange. The rest of the day is a thin dotted line. */
export default function PartMap({ line, day, stops }: { line: [number, number][]; day: [number, number][]; stops: FuelStop[] }) {
  const u = useUnits();
  const ref = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), road = useRef<L.LayerGroup | null>(null), fitted = useRef(false);
  useEffect(() => {
    const m = L.map(ref.current!, { scrollWheelZoom: true });
    mapPictures().addTo(m);
    L.polyline(day, { color: "#111111", weight: 3, opacity: 0.45, dashArray: "2 7" }).addTo(m);
    stops.forEach((s) => L.marker([s.lat, s.lon], { icon: dot(s.warn ? "#b42318" : "#facc15") }).addTo(m).bindPopup(`${u.d(s.km)} · ${u.say(s.name)}`));
    map.current = m; road.current = L.layerGroup().addTo(m); fitted.current = false;
    return () => { m.remove(); map.current = null; };
  }, [day, stops, u]);
  useEffect(() => {
    const m = map.current;
    if (!m || !road.current || line.length < 2) return;
    road.current.clearLayers();
    L.polyline(line, { color: "#ea580c", weight: 5 }).addTo(road.current);
    for (const [p, text] of [[line[0], "This part begins"], [line[line.length - 1], "This part ends"]] as const) L.marker(p, { icon: dot("#111111") }).addTo(road.current).bindPopup(text);
    // Only the first time: the exact line comes later, when the rider may have moved the map already.
    if (!fitted.current) { fitted.current = true; m.fitBounds(L.latLngBounds(line), { padding: [30, 30], animate: false }); }
  }, [line, day, stops, u]);
  return <div ref={ref} className="relative isolate z-0 h-[66dvh] overflow-hidden bg-line" />;
}
