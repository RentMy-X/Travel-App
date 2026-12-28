import Link from "next/link";

export default function Header({ back, title, right }: { back?: string; title?: string; right?: React.ReactNode }) {
  return (
    <header className="sticky top-[var(--beta-h)] z-[1000] border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-3">
        {back ? (
          <Link href={back} className="-ml-2 rounded-lg px-2 py-1 text-xl text-sea" aria-label="Back">
            ‹
          </Link>
        ) : (
          <span className="text-xl" aria-hidden>📍</span>
        )}
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title ?? "Trips"}</h1>
        {right}
      </div>
    </header>
  );
}
