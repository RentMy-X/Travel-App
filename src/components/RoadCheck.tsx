"use client";

import dynamic from "next/dynamic";
import { MapLoading } from "./Spinner";
import { useState } from "react";
import { judgeRoad } from "@/app/accountActions";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import TipBy, { type TipCounts } from "./TipBy";

const RouteMap = dynamic(() => import("./RouteMap"), { ssr: false, loading: () => <MapLoading className="h-56" /> });
const NO_STOPS: never[] = [];

/** What another rider said about a road, with the road on the map, for an admin to say yes or no. */
export default function RoadCheck({ id, line, title, sub, by, counts }: { id: number; line: [number, number][]; title: string; sub: string; by: string; counts: TipCounts }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const judge = (share: boolean) => work(async () => { setError((await judgeRoad(id, share)).error ?? null); });
  return (
    <article className="overflow-hidden rounded-[18px] border border-line">
      <RouteMap line={line} stops={NO_STOPS} />
      <div className="px-4 pt-3.5 pb-4">
        <h2 className="h2">{title}</h2>
        <p className="text-[15px] text-muted">{sub}</p>
        <TipBy name={by} counts={counts} />
        <Problem>{error}</Problem>
        <div className="mt-3.5 flex gap-2.5">
          <button type="button" className="btn flex-1" disabled={pending} onClick={() => judge(true)}>Approve</button>
          <button type="button" className="btn-ghost flex-1 !border-[#b9bcbe]" disabled={pending} onClick={() => judge(false)}>Do not share</button>
        </div>
      </div>
    </article>
  );
}
