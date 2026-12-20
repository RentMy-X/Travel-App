"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Place } from "@/lib/types";

/** Tap the map to drop a pin and give it a name: for places the search can't find. */
export default function MapPick({ initialName, center, onPick, onCancel }: {
  initialName: string; center: [number, number] | null; onPick: (p: Place) => void; onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pt, setPt] = useState<[number, number] | null>(null);
  const [name, setName] = useState(initialName);

  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current).setView(center ?? [-29, 25], center ? 10 : 5);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(map);
    const icon = L.divIcon({ className: "", html: `<div style="width:20px;height:20px;border-radius:50%;background:#b42318;border:3px solid white;box-shadow:0 0 3px #0008"></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });
    let marker: L.Marker | null = null;
    map.on("click", (e: L.LeafletMouseEvent) => {
      const p: [number, number] = [+e.latlng.lat.toFixed(5), +e.latlng.lng.toFixed(5)];
      if (marker) marker.setLatLng(p);
      else marker = L.marker(p, { icon }).addTo(map);
      setPt(p);
    });
    return () => { map.remove(); };
  }, [center]);

  return (
    <div className="mt-2 space-y-2 rounded-xl border border-line bg-white p-3">
      <p className="text-sm">Zoom in and tap the exact spot, then give it a name.</p>
      <div ref={ref} className="relative isolate z-0 h-72 overflow-hidden rounded-xl border border-line" />
      <input className="input" value={name} placeholder="Name, e.g. Kameel Rust & Vrede" onChange={(e) => setName(e.target.value)} />
      <div className="flex gap-2">
        <button type="button" className="btn flex-1" disabled={!pt || name.trim().length < 2}
          onClick={() => pt && onPick({ name: name.trim(), lat: pt[0], lon: pt[1] })}>
          {pt ? "Use this spot" : "Tap the map first"}
        </button>
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
