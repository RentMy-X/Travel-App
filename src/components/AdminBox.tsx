/** Black box for what only an admin can do (Jesse, Dec 26). With onChange it is a tick box, else a line of text. */
export default function AdminBox({ title, sub, checked, onChange }: { title: string; sub?: string; checked?: boolean; onChange?: (v: boolean) => void }) {
  const words = <span className="text-[17px] leading-snug font-semibold">{title}{sub && <span className="block text-[15px] font-normal text-[#d4d4d4]">{sub}</span>}</span>;
  return (
    <section aria-label="Admin" className="rounded-2xl bg-ink px-4 py-3.5 text-white">
      <p className="mb-1.5 text-sm font-semibold text-[#facc15]">Admin, other riders never see this</p>
      {onChange ? (
        <label className="flex min-h-11 cursor-pointer items-start gap-3.5">
          <input type="checkbox" className="size-[26px] shrink-0 accent-sea" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />{words}
        </label>
      ) : words}
    </section>
  );
}
