"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { mapPictures } from "./mapPictures";
import { Busy } from "./Spinner";
import type { TripMapData } from "@/lib/tripMap";

const BED = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6v13M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.8"/></svg>';
const FLAG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="white" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 21V4h11l-2 4 2 4H6"/></svg>';
const SIZE = 28, GAP = 4;
type Pin = { at: [number, number]; name: string; lines: string[]; end: boolean };

/** Name and dates of a stop. Built as elements, so that a place name is never read as HTML. */
function words(p: Pin): HTMLElement {
  const box = document.createElement("div"), b = document.createElement("b");
  b.textContent = p.name.replace(" (", "\n("); // "Nxuba (Cradock)" on two lines
  b.style.cssText = "display:block;white-space:pre-line;font-size:14px;line-height:1.15";
  box.append(b, ...p.lines.map((t) => { const s = document.createElement("span"); s.textContent = t; s.style.cssText = "display:block;font-size:12px;line-height:1.2;color:#5c5f62"; return s; }));
  return box;
}

/**
 * The whole trip: all days in orange, a bed at every town it sleeps in, a flag where it starts and ends. Names sit next to their stop where
 * there is room, on the side with room; the ones that don't fit come when zooming in, or with a tap on the bed.
 */
export default function WholeTripMap({ roads, straight, nights, ends }: TripMapData) {
  const ref = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, { zoomSnap: 0.25 });
    const pictures = mapPictures().addTo(map);
    pictures.on("load", () => setLoading(false));
    // Where a picture keeps failing, the route is still worth seeing.
    const late = setTimeout(() => setLoading(false), 20_000);
    for (const line of roads) L.polyline(line, { color: "#ea580c", weight: 4, interactive: false }).addTo(map);
    for (const line of straight) L.polyline(line, { color: "#ea580c", weight: 3, dashArray: "4 8", interactive: false }).addTo(map);
    const pins: Pin[] = [...ends.map((e) => ({ at: e.at, name: e.name, lines: [e.text], end: true })), ...nights.map((n) => ({ at: n.at, name: n.name, lines: n.when, end: false }))];
    const labels = pins.map((p) => {
      const icon = L.divIcon({ className: "", html: `<div style="width:${SIZE}px;height:${SIZE}px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:${p.end ? "#c2410c" : "#111"};border:2px solid white;box-shadow:0 0 3px #0008">${p.end ? FLAG : BED}</div>`, iconSize: [SIZE, SIZE], iconAnchor: [SIZE / 2, SIZE / 2] });
      L.marker(p.at, { icon, title: p.name, zIndexOffset: p.end ? 100 : 0 }).addTo(map).bindPopup(words(p));
      const el = words(p);
      el.style.cssText = "position:absolute;z-index:550;padding:3px 7px;border-radius:8px;background:#fffffff2;color:#111;width:max-content;max-width:124px;box-shadow:0 0 3px #0005;pointer-events:none";
      map.getPane("markerPane")!.append(el);
      return el;
    });
    /** Puts the names next to their stops in this order; gives the ones there was no room for. */
    const layout = (order: number[]) => {
      const dots = pins.map((p) => map.latLngToLayerPoint(p.at)), r = SIZE / 2 + GAP;
      const seen = map.getPixelBounds().min!.subtract(map.getPixelOrigin()), size = map.getSize();
      const taken = dots.map((d) => ({ x: d.x - SIZE / 2, y: d.y - SIZE / 2, w: SIZE, h: SIZE }));
      taken.push({ x: seen.x, y: seen.y, w: 50, h: 84 }); // the + and - buttons
      const left: number[] = [], put: { i: number; x: number; y: number }[] = [];
      for (const i of order) {
        const { x, y } = dots[i], { w, h } = sizes[i];
        if (x < seen.x || y < seen.y || x > seen.x + size.x || y > seen.y + size.y) continue;
        // Beside the stop, else under or above it, moved along to stay on the map near its edge.
        const along = Math.max(x - w + SIZE / 2, Math.min(x - SIZE / 2, Math.max(seen.x + 6, Math.min(seen.x + size.x - 6 - w, x - w / 2))));
        const spots = [[x + r, y - h / 2], [x - r - w, y - h / 2], ...[along, x - SIZE / 2, x - w + SIZE / 2].flatMap((a) => [[a, y + r], [a, y - r - h]])];
        const fits = spots.filter(([a, b]) => a >= seen.x + 4 && a + w <= seen.x + size.x - 4 && b >= seen.y + 4 && b + h <= seen.y + size.y - 4
          && !taken.some((t) => a < t.x + t.w && a + w > t.x && b < t.y + t.h && b + h > t.y));
        // Where it covers the least of the road.
        const covers = fits.map(([a, b]) => road.filter((d) => d.x > a && d.x < a + w && d.y > b && d.y < b + h).length);
        const spot = fits[covers.indexOf(Math.min(...covers))];
        if (!spot) { left.push(i); continue; }
        taken.push({ x: spot[0], y: spot[1], w, h });
        put.push({ i, x: spot[0], y: spot[1] });
      }
      return { left, put };
    };
    let road: L.Point[] = [];
    let sizes: { w: number; h: number }[] = [];
    const measure = () => labels.map((el) => ({ w: el.offsetWidth + 2, h: el.offsetHeight + 2 }));
    const place = () => {
      sizes = measure();
      // One point every few pixels is enough to see where the road is.
      road = [];
      for (const line of roads) for (const p of line) { const d = map.latLngToLayerPoint(p), z = road[road.length - 1]; if (!z || z.distanceTo(d) > 5) road.push(d); }
      let order = pins.map((_, i) => i), best = layout(order);
      // Names without room go first in the next try.
      for (let n = 0, now = best; n < 12 && now.left.length; n++) {
        order = [...now.left, ...order.filter((i) => !now.left.includes(i))];
        now = layout(order);
        if (now.left.length < best.left.length) best = now;
      }
      labels.forEach((el) => { el.style.visibility = "hidden"; });
      for (const { i, x, y } of best.put) Object.assign(labels[i].style, { left: `${x}px`, top: `${y}px`, visibility: "visible" });
    };
    let gone = false;
    document.fonts?.ready.then(() => { if (!gone) place(); }); // the names get their real width with the app's own letters
    const all = L.latLngBounds([...roads.flat(), ...straight.flat(), ...pins.map((p) => p.at)]);
    map.on("zoomstart", () => labels.forEach((el) => { el.style.visibility = "hidden"; }));
    map.on("zoomend moveend resize", place);
    if (all.isValid()) map.fitBounds(all, { padding: [36, 36], maxZoom: 13 });
    else map.setView([20, 10], 1);
    return () => { gone = true; clearTimeout(late); map.remove(); };
  }, [roads, straight, nights, ends]);
  return (
    <div className="relative isolate z-0 flex-1">
      <div ref={ref} role="region" aria-label="Map of the whole trip" className="whole-trip absolute inset-0 bg-line !font-sans" />
      {loading && <p role="status" className="absolute inset-x-0 top-3 z-[1000] mx-auto w-fit rounded-full bg-white px-4 py-2 text-[15px] font-semibold shadow"><Busy>Loading the map…</Busy></p>}
    </div>
  );
}
