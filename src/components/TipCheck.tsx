"use client";

import dynamic from "next/dynamic";
import { MapLoading } from "./Spinner";
import { useState } from "react";
import { judgeTip } from "@/app/accountActions";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import TipBy, { type TipCounts } from "./TipBy";

const SpotMap = dynamic(() => import("./SpotMap"), { ssr: false, loading: () => <MapLoading className="h-48" /> });

/** One tip of another rider, with what an admin needs to say yes or no. */
export default function TipCheck({ id, seen, lat, lon, title, sub, note, photo, by, counts }: { id: number; seen: string; lat: number; lon: number; title: string; sub: string; note: string; photo: boolean; by: string; counts: TipCounts }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const judge = (share: boolean) => work(async () => { setError((await judgeTip(id, seen, share)).error ?? null); });
  return (
    <article className="overflow-hidden rounded-[18px] border border-line">
      <SpotMap lat={lat} lon={lon} />
      <div className="px-4 pt-3.5 pb-4">
        <h2 className="h2">{title}</h2>
        <p className="text-[15px] text-muted">{sub}</p>
        {note && <p className="mt-2 leading-snug break-words whitespace-pre-line">{note}</p>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo && <a href={`/api/tips/${id}/photo`} target="_blank" rel="noreferrer"><img src={`/api/tips/${id}/photo`} alt="Photo with the tip" className="mt-3 max-h-64 w-full rounded-xl bg-line object-cover" /></a>}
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
