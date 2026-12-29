"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { mapPictures } from "./mapPictures";
import type { Area } from "./PickArea";
import { Busy } from "./Spinner";
import type { Place } from "@/lib/types";

const dot = (color: string) => L.divIcon({ className: "", html: `<div style="width:20px;height:20px;border-radius:50%;background:${color};border:3px solid white;box-shadow:0 0 3px #0008"></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });

/**
 * Tap the map to choose a place the search can't find, or puts in the wrong spot. It opens on the ride's road, else on what the rider
 * just searched for (`found`), the places chosen so far, or near the rider (`here`). The name is asked for only after the tap, because
 * the box was taken for a search (Jesse, Dec 28), and is filled in already. `typed`: what the rider looked for, for a farm or viewpoint without a town.
 */
export default function MapPick({ typed, area, found, here, onPick, onCancel }: {
  typed: string; area: Area; found: [number, number] | null; here: [number, number] | null; onPick: (p: Place) => void; onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pt, setPt] = useState<[number, number] | null>(null);
  const [name, setName] = useState("");
  const [looking, setLooking] = useState(false);
  const own = useRef(false); // the rider wrote the name: keep it when the dot moves
  // Where the map opens is settled once: it must not jump while the rider is looking for the place.
  const [open] = useState({ area, found, here });

  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current);
    const line = open.area.line, places = (open.area.places ?? []).filter((p) => !!p).map((p) => [p.lat, p.lon] as [number, number]);
    if (line) map.fitBounds(L.latLngBounds(line), { padding: [24, 24], maxZoom: 13 });
    else if (open.found) map.setView(open.found, 10);
    else if (places.length > 1) map.fitBounds(L.latLngBounds(places), { padding: [24, 24], maxZoom: 9 });
    else if (places.length) map.setView(places[0], 9);
    else if (open.here) map.setView(open.here, 8);
    else map.setView([20, 10], 1);
    mapPictures().addTo(map);
    // The road and its places only show the way: a tap on them is a tap on the map.
    if (line) L.polyline(line, { color: "#ea580c", weight: 5, interactive: false }).addTo(map);
    for (const p of places) L.marker(p, { icon: dot("#111"), interactive: false, keyboard: false }).addTo(map);
    let marker: L.Marker | null = null;
    map.on("click", (e: L.LeafletMouseEvent) => {
      // A map moved around the world counts on past 180.
      const at = e.latlng.wrap(), p: [number, number] = [+at.lat.toFixed(5), +at.lng.toFixed(5)];
      if (marker) marker.setLatLng(e.latlng);
      else marker = L.marker(e.latlng, { icon: dot("#b42318"), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(map);
      setPt(p);
    });
    return () => { map.remove(); };
  }, [open]);

  useEffect(() => {
    if (!pt || own.current) return;
    const stop = new AbortController();
    setName("");
    setLooking(true);
    fetch(`/api/tips/near?lat=${pt[0]}&lon=${pt[1]}`, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(15000)]) })
      .then((r) => r.json()).catch(() => ({})).then((j: { place?: string }) => {
        if (stop.signal.aborted) return;
        setLooking(false);
        if (own.current) return;
        // "Big Sur" in the town, "near Big Sur" or "22 km from Big Sur" outside it: there, what the rider looked for says more.
        const [, out, town] = /^(near |\d+ km from )?(.*)$/.exec(j.place ?? "") ?? [];
        setName(town && !out ? town : typed.trim() || (town ? `Near ${town}` : ""));
      });
    return () => stop.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pt]);

  return (
    <div className="mt-2 space-y-3 rounded-xl border border-line bg-white p-3">
      <p className="font-semibold">Move the map and tap the place</p>
      <div ref={ref} className="relative isolate z-0 h-72 overflow-hidden rounded-xl border border-line" />
      {pt && (
        <div>
          <label className="block"><span className="label">Name for this place</span>
            <input className="input" value={name} maxLength={80} onChange={(e) => { own.current = !!e.target.value.trim(); setName(e.target.value); }} /></label>
          {looking && !own.current && <p role="status" className="muted mt-1"><Busy>Looking up the name…</Busy></p>}
          <p className="muted mt-1">Only a name, it does not search. Tap the map again to move the dot.</p>
        </div>
      )}
      <div className="flex gap-2">
        {pt && <button type="button" className="btn flex-1" disabled={name.trim().length < 2} onClick={() => onPick({ name: name.trim(), lat: pt[0], lon: pt[1] })}>Use this place</button>}
        <button type="button" className={`btn-ghost ${pt ? "" : "flex-1"}`} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
