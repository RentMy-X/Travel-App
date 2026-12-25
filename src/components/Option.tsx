/** One answer to a question: a big box to tap, with what it means under it. */
export default function Option({ on, pick, title, sub }: { on: boolean; pick: () => void; title: string; sub?: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={pick}
      className={`flex min-h-[68px] w-full items-center gap-3.5 rounded-[14px] border-2 px-3.5 py-2.5 text-left ${on ? "border-sea" : "border-line"}`}>
      <span aria-hidden className={`flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-sea" : "border-[#8a8d90]"}`}>{on && <span className="size-2.5 rounded-full bg-sea" />}</span>
      <span><span className="block text-[17px] leading-snug font-semibold">{title}</span>{sub && <span className="block text-[15px] leading-snug text-muted">{sub}</span>}</span>
    </button>
  );
}
