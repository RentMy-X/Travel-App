"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { mapPictures, smallRoadPictures } from "./mapPictures";
import { inArea, SMALL_COLOUR, SMALL_FROM, SMALL_TO } from "@/lib/gravel";
import { SCENIC_ICON } from "@/lib/scenic";
import type { FuelPlan, FuelStop } from "@/lib/types";
import { useUnits } from "./UnitsProvider";

export type TipPin = { lat: number; lon: number; label: string; scenic?: boolean };
const NONE: TipPin[] = [];

/** `full`: fills the screen it is on, with the small roads and what their colours mean (Jesse, Dec 30). */
export default function RouteMap({ line, stops, tips = NONE, other, planFirst = true, full = false, close }: { close?: FuelPlan["dest_near"]; full?: boolean; tips?: TipPin[]; other?: [number, number][]; planFirst?: boolean; line: [number, number][]; stops: FuelStop[] }) {
  const u = useUnits();
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0);
  useEffect(() => {
    if (!ref.current || line.length < 2) return;
    const map = L.map(ref.current, { scrollWheelZoom: full });
    mapPictures().addTo(map);
    if (full) {
      smallRoadPictures().addTo(map);
      map.on("zoomend", () => setZoom(map.getZoom()));
    }
    const bounds = L.latLngBounds(line);
    if (other && other.length > 1) {
      // Two roads to choose from, in the colours of their buttons: the first orange, the second black. Black is wider and
      // underneath, so where they share the road both show.
      const [first, second] = planFirst ? [line, other] : [other, line];
      L.polyline(second, { color: "#111111", weight: 8 }).addTo(map);
      L.polyline(first, { color: "#ea580c", weight: 4 }).addTo(map);
      bounds.extend(L.latLngBounds(other));
    } else L.polyline(line, { color: "#ea580c", weight: 4 }).addTo(map);
    const dot = (color: string) => L.divIcon({ className: "", html: `<div style="width:16px;height:16px;border-radius:50%;background:${color};border:3px solid white;box-shadow:0 0 2px #0006"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
    L.marker(line[0], { icon: dot("#111111") }).addTo(map).bindPopup("Start");
    L.marker(line[line.length - 1], { icon: dot("#111111") }).addTo(map).bindPopup("Destination");
    stops.forEach((s) => L.marker([s.lat, s.lon], { icon: dot(s.warn ? "#b42318" : "#facc15") }).addTo(map).bindPopup(`${u.d(s.km)} · ${u.say(s.name)}`));
    if (close) {
      L.marker([close.lat, close.lon], { icon: dot("#facc15") }).addTo(map).bindPopup(u.say(`Closest fuel, ${close.km} km from where the day ends`));
      bounds.extend([close.lat, close.lon]);
    }
    const pin = L.divIcon({ className: "", html: `<div style="width:14px;height:14px;border-radius:50%;background:white;border:4px solid #ea580c;box-shadow:0 0 2px #0006"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] });
    const scenic = L.divIcon({ className: "", html: `<svg viewBox="0 0 24 24" width="34" height="34" style="display:block;border-radius:50%;border:2px solid white;background:white;box-shadow:0 0 3px #0008">${SCENIC_ICON}</svg>`, iconSize: [34, 34], iconAnchor: [17, 17] });
    tips.forEach((t) => L.marker([t.lat, t.lon], { icon: t.scenic ? scenic : pin, title: t.label }).addTo(map).bindPopup(t.label));
    map.fitBounds(bounds, { padding: [20, 20] });
    return () => { map.remove(); };
  }, [line, stops, tips, other, planFirst, full, u, close]);
  if (!full) return <div ref={ref} className="relative isolate z-0 h-56 overflow-hidden bg-line" />;
  const swatch = (color: string) => <span aria-hidden className="mr-1.5 inline-block h-1 w-5 rounded-full align-middle" style={{ background: color }} />;
  return (
    <>
      {inArea(line) && zoom > 0 && zoom <= SMALL_TO && (
        <p className="bg-paper px-5 pb-2 text-[15px] leading-snug">
          {zoom < SMALL_FROM ? "Zoom in to see the small roads." : <>Small roads: <span className="whitespace-nowrap">{swatch(SMALL_COLOUR.gravel)}gravel</span>, <span className="whitespace-nowrap">{swatch(SMALL_COLOUR.other)}tar or not known</span></>}
        </p>
      )}
      <div ref={ref} role="region" aria-label="Map of the day" className="whole-trip relative isolate z-0 flex-1 overflow-hidden bg-line" />
    </>
  );
}
