"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { FuelStop } from "@/lib/types";
import { Busy, MapLoading } from "./Spinner";

const PartMap = dynamic(() => import("./PartMap"), { ssr: false, loading: () => <MapLoading className="h-[66dvh]" /> });
type Line = [number, number][];

/** One part of the day's road. It is there at once from the plan's own line, which cuts corners, and then once more with every bend. */
export default function StretchMap({ legId, from, to, rough, day, stops }: { legId: number; from: number; to: number; rough: Line; day: Line; stops: FuelStop[] }) {
  const [exact, setExact] = useState<Line | null | undefined>(undefined); // null: it can't be had
  useEffect(() => {
    let on = true;
    setExact(undefined);
    fetch(`/api/legs/${legId}/stretch?from=${from}&to=${to}`, { signal: AbortSignal.timeout(65_000) })
      .then((r) => r.json()).then((j: { line?: Line | null }) => { if (on) setExact(j.line && j.line.length > 1 ? j.line : null); })
      .catch(() => { if (on) setExact(null); });
    return () => { on = false; };
  }, [legId, from, to]);
  return (
    <>
      <PartMap line={exact ?? rough} day={day} stops={stops} />
      <div role="status" className="muted px-5 pt-3">
        {exact === undefined ? <Busy>Drawing every bend…</Busy> : exact === null ? "The bends could not be drawn exactly, so the line cuts some corners." : "The dark dots are where this part begins and ends. Yellow dots are fuel stops."}
      </div>
    </>
  );
}
