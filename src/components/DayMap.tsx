"use client";

import dynamic from "next/dynamic";
import { Busy, MapLoading } from "./Spinner";
import { useEffect, useState } from "react";
import { repairNames } from "@/lib/planClient";
import type { FuelStop } from "@/lib/types";
import type { TipPin } from "./RouteMap";

const RouteMap = dynamic(() => import("./RouteMap"), { ssr: false, loading: () => <MapLoading className="h-56" /> });

type Line = [number, number][];
/** Two roads to choose from: the one the plan does not use yet, and whether the plan's own road is on the first (orange) button. */
export type RoadChoice = { other?: Line; planFirst: boolean };

export default function DayMap({ legId, line, stops, tips, choice }: { tips?: TipPin[]; legId: number; line: Line; stops: FuelStop[]; choice?: RoadChoice }) {
  // Older plans may have stops without a town name: look them up quietly in the background.
  const unnamed = stops.some((s) => /^(Fuel station|Refueling Point) \(/.test(s.name));
  useEffect(() => { if (unnamed) repairNames(legId); }, [unnamed, legId]);
  // Plans made before both roads were stored: fetch the second one once.
  const [found, setFound] = useState<Line | null>(null);
  const [looking, setLooking] = useState(false);
  const missing = !!choice && !choice.other;
  useEffect(() => {
    if (!missing) return;
    let on = true;
    setLooking(true);
    fetch(`/api/legs/${legId}/road`, { method: "POST" }).then((r) => r.json()).then((j: { line?: Line | null }) => { if (on && j.line) setFound(j.line); }).catch(() => {}).finally(() => { if (on) setLooking(false); });
    return () => { on = false; };
  }, [missing, legId]);
  const other = choice ? choice.other ?? found ?? undefined : undefined;
  return <>
    <RouteMap line={line} stops={stops} tips={tips} other={other} planFirst={choice?.planFirst} />
    {looking && !other && <p role="status" className="muted px-5 pt-2"><Busy>Looking up the other road…</Busy></p>}
  </>;
}
