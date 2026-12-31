import Icon from "./Icon";

/** What most riders never need, closed until they tap it (Jesse, Dec 30). */
export default function MoreOptions({ sub, children }: { sub: string; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3">
        <span className="min-w-0 flex-1"><span className="block text-[17px] leading-snug font-semibold">More options</span><span className="block text-[15px] leading-snug text-muted short:hidden">{sub}</span></span>
        <Icon name="next" size={18} className="text-[#8a8d90] transition group-open:rotate-90" />
      </summary>
      <div className="space-y-1 pt-2">{children}</div>
    </details>
  );
}
