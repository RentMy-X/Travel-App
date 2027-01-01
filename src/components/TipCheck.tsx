"use client";

import dynamic from "next/dynamic";
import { MapLoading } from "./Spinner";
import { useState } from "react";
import { askRider, judgeTip } from "@/app/accountActions";
import { useRouter } from "@/lib/useGo";
import type { TipMessage } from "@/lib/tipQuestions";
import type { Tip } from "@/lib/tips";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import { nudge } from "./Nudge";
import TipBy, { type TipCounts } from "./TipBy";
import TipForm from "./TipForm";
import TipTalk from "./TipTalk";

const SpotMap = dynamic(() => import("./SpotMap"), { ssr: false, loading: () => <MapLoading className="h-48" /> });

/** One tip of another rider, with what an admin needs to say yes or no: they can also ask the rider first, or edit it (Jesse, Jan 1 2027). `asked`: the rider still has to answer. */
export default function TipCheck({ tip, seen, title, sub, by, counts, talk, ask, asked }: { tip: Tip; seen: string; title: string; sub: string; by: string; counts: TipCounts; talk: TipMessage[]; ask: boolean; asked: boolean }) {
  const { id, note } = tip, first = by.trim().split(/\s+/)[0], router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false), [question, setQuestion] = useState(""), [editing, setEditing] = useState(false);
  const [pending, work] = useWork();
  const judge = (share: boolean) => work(async () => { setError((await judgeTip(id, seen, share)).error ?? null); });
  const send = () => work(async () => {
    if (!question.trim()) return setError("Write your question first.");
    try {
      const r = await askRider(id, seen, question);
      setError(r.error ?? null);
      if (!r.error) { setAsking(false); setQuestion(""); }
    } catch { setError("Your question wasn't sent. Check your signal and try again."); }
  });
  return (
    <article className="overflow-hidden rounded-[18px] border border-line">
      <SpotMap lat={tip.lat} lon={tip.lon} />
      <div className="px-4 pt-3.5 pb-4">
        {asked && <span className="tag mb-1.5">Waits for {first}&apos;s answer</span>}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="h2">{title}</h2>
            <p className="text-[15px] text-muted">{sub}</p>
          </div>
          <button type="button" className="lnk -my-1 shrink-0" disabled={pending} onClick={() => setEditing(true)}>Edit tip</button>
        </div>
        {note && <p className="mt-2 leading-snug break-words whitespace-pre-line">{note}</p>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {tip.has_photo && <a href={`/api/tips/${id}/photo`} target="_blank" rel="noreferrer"><img src={`/api/tips/${id}/photo`} alt="Photo with the tip" className="mt-3 max-h-64 w-full rounded-xl bg-line object-cover" /></a>}
        <TipBy name={by} counts={counts} />
        {talk.length > 0 && <div className="mt-2"><TipTalk messages={talk} names /></div>}
        {asking && (
          <label className="mt-3 block text-[15px] font-semibold">What do you want to ask {first}?
            <textarea autoFocus className="input mt-1 block !py-2 font-normal" rows={2} maxLength={500} value={question} onChange={(e) => { setQuestion(e.target.value); setError(null); }} />
          </label>
        )}
        <Problem>{error}</Problem>
        {asking ? (
          <div className="mt-2.5 flex gap-2.5">
            <button type="button" className="btn-ghost flex-1 !border-[#b9bcbe]" disabled={pending} onClick={() => { setAsking(false); setError(null); }}>Cancel</button>
            <button type="button" className="btn flex-1" disabled={pending} onClick={send}>Send</button>
          </div>
        ) : (
          <>
            <div className="mt-3.5 flex gap-2.5">
              <button type="button" className="btn flex-1" disabled={pending} onClick={() => judge(true)}>Approve</button>
              <button type="button" className="btn-ghost flex-1 !border-[#b9bcbe]" disabled={pending} onClick={() => judge(false)}>Do not share</button>
            </div>
            {ask && <button type="button" className="btn-ghost mt-2.5 w-full !border-[#b9bcbe]" disabled={pending} onClick={() => { setAsking(true); setError(null); }}>{talk.length ? `Ask ${first} another question` : `Ask ${first} a question`}</button>}
          </>
        )}
      </div>
      {editing && <TipForm admin start={{ ...tip, station: tip.radius_m !== 300 }} close={() => setEditing(false)}
        save={async (t) => {
          try {
            const r = await fetch(`/api/tips/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...t, seen }), signal: AbortSignal.timeout(60_000) });
            if (!r.ok || r.redirected) return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "The tip wasn't saved. Try again.";
          } catch { return "The tip wasn't saved. Check your signal and try again."; }
          setEditing(false);
          router.refresh();
          nudge();
        }} />}
    </article>
  );
}
