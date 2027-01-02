"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import Icon from "./Icon";
import { Busy, MapLoading } from "./Spinner";
import { useEffect, useState } from "react";
import { repairNames } from "@/lib/planClient";
import type { FuelPlan, FuelStop } from "@/lib/types";
import type { TipPin } from "./RouteMap";

const RouteMap = dynamic(() => import("./RouteMap"), { ssr: false, loading: () => <MapLoading className="h-56" /> });

const FullMap = dynamic(() => import("./RouteMap"), { ssr: false, loading: () => <MapLoading className="flex-1" /> });

type Line = [number, number][];
/** Two roads to choose from: the one the plan does not use yet, and whether the plan's own road is on the first (orange) button. */
export type RoadChoice = { other?: Line; planFirst: boolean };

/** `full`: the address of the screen with the same map, large. Left out on that screen itself. */
export default function DayMap({ legId, line, stops, tips, choice, full, close }: { close?: FuelPlan["dest_near"]; full?: string; tips?: TipPin[]; legId: number; line: Line; stops: FuelStop[]; choice?: RoadChoice }) {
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
  const map = { line, stops, tips, other, close, planFirst: choice?.planFirst };
  return <>
    {full ? (
      <div className="relative">
        <RouteMap {...map} />
        <Link href={full} className="absolute top-2.5 right-2.5 z-10 flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-[15px] font-bold shadow active:bg-sand"><Icon name="expand" size={18} />Full screen</Link>
      </div>
    ) : <FullMap {...map} full />}
    {looking && !other && <p role="status" className="muted px-5 pt-2"><Busy>Looking up the other road…</Busy></p>}
  </>;
}
