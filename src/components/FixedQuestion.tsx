import type { FixAsk, FixChoice } from "@/lib/fixedDays";

/** What to do when new towns make the way to a place on fixed days shorter or too long. */
export default function FixedQuestion({ ask, pick, keep, onKeep }: { ask: FixAsk; pick: (k: FixChoice) => void; keep: string; onKeep: () => void }) {
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-xl leading-tight font-bold">{ask.title}</h2>
        <p className="mt-1 leading-snug">{ask.sub}</p>
      </div>
      {ask.options.map((o) => (
        <button key={o.key} type="button" className="btn-ghost w-full flex-col !items-start !gap-0.5 !px-4 !py-3 !text-left" onClick={() => pick(o.key)}>
          <span className="text-[17px] leading-snug">{o.title}</span><span className="text-[15px] leading-snug font-normal text-muted">{o.sub}</span>
        </button>
      ))}
      <button type="button" className="lnk" onClick={onKeep}>{keep}</button>
    </div>
  );
}
