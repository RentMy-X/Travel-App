import type { AnswerTotals } from "@/lib/tips";
import { agreeText } from "@/lib/tips";

/** How many riders agree with a tip, in words and as a bar. */
export default function AgreeBar({ totals }: { totals: AnswerTotals }) {
  return (
    <div>
      <p className="text-[17px] leading-snug font-bold">{agreeText(totals)}</p>
      {totals.total > 0 && <div aria-hidden className="mt-2 h-2.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-[#15803d]" style={{ width: `${(100 * totals.agree) / totals.total}%` }} /></div>}
    </div>
  );
}
