/** What a rider sent in: all of it, and what became of it. */
export type TipCounts = { total: number; approved: number; declined: number; waiting: number };

/** Who added a tip, and how many of theirs were approved and declined, as a share of all they added (Jesse, Dec 30). For admins only: other riders never see a name. */
export default function TipBy({ name, counts: c }: { name: string; counts: TipCounts }) {
  const share = (n: number) => `${n} (${Math.round((n * 100) / Math.max(1, c.total))}%)`;
  return (
    <div className="mt-3 rounded-xl bg-sand px-3.5 py-2.5 text-[15px] leading-snug">
      <p className="break-words">Added by <b>{name}</b></p>
      <p>{c.total} {c.total === 1 ? "tip" : "tips"} in total: {share(c.approved)} approved, {share(c.declined)} declined, {share(c.waiting)} waiting</p>
    </div>
  );
}
