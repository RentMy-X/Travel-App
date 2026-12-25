"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { repairNames } from "@/lib/planClient";
import type { FuelStop } from "@/lib/types";

const RouteMap = dynamic(() => import("./RouteMap"), { ssr: false, loading: () => <div className="h-56 bg-line" /> });

export default function DayMap({ legId, line, stops, tips }: { tips?: { lat: number; lon: number; label: string }[]; legId: number; line: [number, number][]; stops: FuelStop[] }) {
  // Older plans may have stops without a town name: look them up quietly in the background.
  const unnamed = stops.some((s) => /^(Fuel station|Refueling Point) \(/.test(s.name));
  useEffect(() => { if (unnamed) repairNames(legId); }, [unnamed, legId]);
  return <RouteMap line={line} stops={stops} tips={tips} />;
}
