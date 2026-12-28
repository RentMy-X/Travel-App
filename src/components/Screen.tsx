import Link from "next/link";
import Icon, { type IconName } from "./Icon";

/** A screen's heading: back arrow (or none on the main screens), title and one line under it. */
export function ScreenHead({ title, sub, back, onBack, right }: { title: string; sub?: React.ReactNode; back?: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <>
    {/* Next skips the sticky header when it scrolls a new page to its top, and so left pages scrolled a little, with the first row behind the header (Jesse, Dec 26). This line is what it looks at instead. */}
    <div aria-hidden />
    <header className="sticky top-[var(--beta-h)] z-[1000] bg-paper/95 backdrop-blur">
      <div className={`mx-auto flex max-w-xl items-center gap-1 ${back || onBack ? "px-2 py-2.5" : "px-5 pt-4 pb-2.5"}`}>
        {onBack && <button type="button" aria-label="Back" onClick={onBack} className="flex size-11 shrink-0 items-center justify-center rounded-xl active:bg-sand"><Icon name="back" size={24} /></button>}
        {back && <Link href={back} aria-label="Back" className="flex size-11 shrink-0 items-center justify-center rounded-xl active:bg-sand"><Icon name="back" size={24} /></Link>}
        <div className="min-w-0 flex-1">
          <h1 className={`${back || onBack ? "text-[22px]" : "text-[30px]"} leading-tight font-bold tracking-tight break-words`}>{title}</h1>
          {sub && <div className="text-[15px] leading-snug text-muted">{sub}</div>}
        </div>
        {right}
      </div>
    </header>
    </>
  );
}

export function Screen({ children, className = "space-y-4" }: { children: React.ReactNode; className?: string }) {
  return <main className={`mx-auto max-w-xl px-5 pt-1.5 pb-8 ${className}`}>{children}</main>;
}

/** What a tappable row looks like inside: icon, bold line, grey line, and an arrow or a word on the right. */
export function RowBody({ icon, title, sub, right }: { icon?: IconName | React.ReactElement; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <>
      {typeof icon === "string" ? <Icon name={icon as IconName} className="text-muted" /> : icon}
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] leading-snug font-semibold break-words">{title}</span>
        {sub && <span className="block text-[15px] leading-snug text-muted">{sub}</span>}
      </span>
      {right ?? <Icon name="next" size={18} className="text-[#8a8d90]" />}
    </>
  );
}

export function RowLink({ href, external, ...body }: { href: string; external?: boolean } & Parameters<typeof RowBody>[0]) {
  return external
    ? <a href={href} target="_blank" rel="noreferrer" className="row"><RowBody {...body} /></a>
    : <Link href={href} className="row"><RowBody {...body} /></Link>;
}
