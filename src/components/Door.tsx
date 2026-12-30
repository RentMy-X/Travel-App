/** A screen before the app itself. Its main button comes right below the text, without empty space in between (Jesse, Dec 30). */
export default function Door({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto -mb-28 flex min-h-dvh max-w-xl flex-col px-5 pt-5 pb-[calc(24px+env(safe-area-inset-bottom))]">
      <h1 className="text-[30px] leading-tight font-bold tracking-tight break-words">{title}</h1>
      {sub && <p className="text-[15px] leading-snug text-muted">{sub}</p>}
      <div className="flex flex-1 flex-col gap-5 pt-4">{children}</div>
    </main>
  );
}
export const Sand = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-2xl bg-sand p-4"><h2 className="font-bold">{title}</h2><div className="space-y-2 text-[15px] leading-snug">{children}</div></section>
);
