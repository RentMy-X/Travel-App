/** One answer to a question: a big box to tap, with what it means under it. `aside`: a small drawing on the right. `many`: more than one may be picked. */
export default function Option({ on, pick, title, sub, many, aside }: { many?: boolean; aside?: React.ReactNode; on: boolean; pick: () => void; title: string; sub?: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={pick}
      className={`flex min-h-[68px] w-full items-center gap-3.5 rounded-[14px] border-2 px-3.5 py-2.5 text-left ${on ? "border-sea" : "border-line"}`}>
      <span aria-hidden className={`flex size-[22px] shrink-0 items-center justify-center ${many ? "rounded-md" : "rounded-full"} border-2 ${on ? "border-sea" : "border-[#8a8d90]"}`}>{on && <span className={`size-2.5 bg-sea ${many ? "rounded-[2px]" : "rounded-full"}`} />}</span>
      <span><span className="block text-[17px] leading-snug font-semibold">{title}</span>{sub && <span className="block text-[15px] leading-snug text-muted">{sub}</span>}</span>
      {aside && <span className={`ml-auto shrink-0 ${on ? "text-sea" : "text-[#8a8d90]"}`}>{aside}</span>}
    </button>
  );
}
