"use client";

import { useState } from "react";
import { settleDispute } from "@/app/accountActions";
import type { AnswerTotals } from "@/lib/tips";
import { useWork } from "@/lib/useWork";
import AgreeBar from "./AgreeBar";
import { Problem } from "./Fields";
import TipBy, { type TipCounts } from "./TipBy";
import TipMap from "./TipMap";

/** A shared tip that riders dispute, for an admin to keep it or stop sharing it. */
export default function DisputeCheck({ id, seen, lat, lon, title, sub, note, photo, by, counts, totals, disputes }: { id: number; seen: string; lat: number; lon: number; title: string; sub: string; note: string; photo: boolean; by: string; counts: TipCounts; totals: AnswerTotals; disputes: { by: string; when: string; reason: string; note: string }[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const settle = (keep: boolean) => work(async () => { setError((await settleDispute(id, seen, keep)).error ?? null); });
  return (
    <article className="overflow-hidden rounded-[18px] border border-line">
      <TipMap lat={lat} lon={lon} />
      <div className="px-4 pt-3.5 pb-4">
        <span className="tag">Disputed</span>
        <h2 className="h2 mt-1.5">{title}</h2>
        <p className="text-[15px] text-muted">{sub}</p>
        {note && <p className="mt-1.5 leading-snug break-words whitespace-pre-line">{note}</p>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo && <a href={`/api/tips/${id}/photo`} target="_blank" rel="noreferrer"><img src={`/api/tips/${id}/photo`} alt="Photo with the tip" className="mt-3 max-h-64 w-full rounded-xl bg-line object-cover" /></a>}
        {disputes.map((d, i) => (
          <div key={i} className="mt-3 rounded-xl bg-sun-light px-3.5 py-2.5 text-[15px] leading-snug break-words">
            <p>Disputed by <b>{d.by}</b>, {d.when}</p>
            <p className="whitespace-pre-line"><b>{d.reason}.</b> {d.note}</p>
          </div>
        ))}
        <div className="mt-3"><AgreeBar totals={totals} /></div>
        <TipBy name={by} counts={counts} />
        <Problem>{error}</Problem>
        <div className="mt-3.5 flex gap-2.5">
          <button type="button" className="btn flex-1" disabled={pending} onClick={() => settle(true)}>Keep the tip</button>
          <button type="button" className="btn-ghost flex-1 !border-[#b9bcbe]" disabled={pending} onClick={() => settle(false)}>Stop sharing</button>
        </div>
      </div>
    </article>
  );
}
