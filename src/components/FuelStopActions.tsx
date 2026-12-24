"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Busy } from "./Spinner";
import type { StationChoice } from "@/lib/fuel";
import { ON_ROUTE_M } from "@/lib/limits";

/** Under a fuel stop: "Skip this stop" and "Choose another within reach". Later stops that day are worked out again. */
export default function FuelStopActions({ legId, index, stop, fromKm }: {
  legId: number; index: number; fromKm: number; stop: { lat: number; lon: number; name: string };
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "busy" | "list">("idle");
  const [list, setList] = useState<StationChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyText, setBusyText] = useState("");

  const send = async (action: "skip" | "choose", station: { lat: number; lon: number; label?: string }, text: string) => {
    setMode("busy"); setBusyText(text); setError(null);
    try {
      const r = await fetch(`/api/legs/${legId}/stations`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, stop: index, station }), signal: AbortSignal.timeout(110000) });
      const j = await r.json();
      if (!r.ok) setError(j.error ?? "That didn't work. Try again.");
      else { setList(null); router.refresh(); }
    } catch {
      setError("That took too long. Try again in a minute.");
    } finally { setMode("idle"); }
  };
  const open = async () => {
    setMode("busy"); setBusyText("Finding Refueling Points within reach…"); setError(null);
    try {
      const r = await fetch(`/api/legs/${legId}/stations?from=${fromKm}`, { signal: AbortSignal.timeout(110000) });
      const j = await r.json();
      if (!r.ok) { setError(j.error); setMode("idle"); } else { setList(j.stations); setMode("list"); }
    } catch {
      setError("That took too long. Try again in a minute."); setMode("idle");
    }
  };

  return (
    <div className="mt-1 space-y-1">
      {mode === "busy" ? <p className="muted text-xs"><Busy>{busyText}</Busy></p> : mode === "idle" && (
        <span className="flex flex-wrap gap-x-4 text-xs">
          <button type="button" className="text-sea underline" onClick={() => send("skip", { lat: stop.lat, lon: stop.lon, label: stop.name }, "Skipping and planning again…")}>Skip this stop</button>
          <button type="button" className="text-sea underline" onClick={open}>Choose another within reach</button>
        </span>
      )}
      {mode === "list" && list && (
        <div className="space-y-1 rounded-xl bg-sand p-2">
          <p className="label">Refueling Points within reach of the last fill-up</p>
          {list.length === 0 && <p className="text-xs">No other Refueling Points within reach.</p>}
          {list.map((s) => (
            <button key={`${s.lat},${s.lon}`} type="button" className="block w-full rounded-lg bg-paper p-2 text-left text-xs"
              onClick={() => send("choose", { lat: s.lat, lon: s.lon }, "Using this Refueling Point and planning the rest of the day…")}>
              <b>{s.brand || "Refueling Point"}</b> · {s.town}
              <span className="muted block">{s.gap_km} km from the last fill-up · {s.offset_m <= ON_ROUTE_M ? "on the route" : `off the route, about ${Math.max(1, Math.round((s.offset_m * 2) / 1000))} km detour`}{s.cluster > 1 ? ` · ${s.cluster} Refueling Points here` : ""}</span>
            </button>
          ))}
          <button type="button" className="btn-ghost btn-small" onClick={() => setMode("idle")}>Cancel</button>
        </div>
      )}
      {error && <p className="text-xs font-bold text-alert">{error}</p>}
    </div>
  );
}
