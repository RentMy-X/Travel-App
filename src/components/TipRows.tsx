"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Tip } from "@/lib/tips";
import { tipDay, tipIcon, tipTitle } from "@/lib/tips";
import { fmtDay } from "@/lib/dates";
import { useMotion } from "@/lib/motion";
import { useOpenSpots, useWaitingTips } from "@/lib/tipStore";
import Icon from "./Icon";
import { RowBody } from "./Screen";
import { openSpotList, openTip } from "./TipHost";
import { useUnits } from "./UnitsProvider";

const cap = (s: string) => s && s[0].toUpperCase() + s.slice(1);

/** `href`: a screen that this row opens instead of the tip itself. */
export function TipRow({ tip, sub, tag, href }: { tip: Tip; sub: string; tag?: string; href?: string }) {
  // Another rider's tip opens on a screen of its own, to agree with or dispute.
  const own = tip.mine !== false, path = usePathname();
  const body = (
      <RowBody icon={tipIcon(tip)} title={<>{tipTitle(tip)}{tag && <span className="tag ml-2">{tag}</span>}</>}
        sub={<>{tip.note && <span className="block break-words whitespace-pre-line text-ink">{tip.note}</span>}{sub}</>}
        // eslint-disable-next-line @next/next/no-img-element
        right={tip.has_photo ? <img src={`/api/tips/${tip.id}/photo`} alt="" loading="lazy" className="size-14 shrink-0 rounded-xl bg-line object-cover" /> : undefined} />
  );
  if (href) return <Link href={href} className="row">{body}</Link>;
  return own ? <button type="button" className="row" onClick={() => openTip({ ...tip, station: tip.radius_m !== 300 })}>{body}</button> : <Link href={`/tips/${tip.id}?back=${encodeURIComponent(path)}`} className="row">{body}</Link>;
}

/** The tips a riding day passes, in riding order. `bare`: under a heading that names them already. */
export function DayTips({ tips, bare }: { tips: (Tip & { km: number })[]; bare?: boolean }) {
  const u = useUnits();
  if (!tips.length) return null;
  return (
    <section>
      {!bare && <h2 className="h2 mb-2">Tips on this day</h2>}
      {tips.map((t) => <TipRow key={t.id} tip={t} sub={[t.place && cap(u.say(t.place.split(",")[0])), `${u.d(t.km)} from the start`].filter(Boolean).join(", ")} />)}
    </section>
  );
}

/**
 * Tips that couldn't be saved or wait for signal, and one line for the spots that still need their details. That line is
 * away while the rider is riding (Jesse, Dec 25), except on the page with all tips (`all`).
 */
export default function TipsWaiting({ all = false }: { all?: boolean }) {
  const local = useWaitingTips(), spots = useOpenSpots(), motion = useMotion();
  const failed = local.filter((t) => !t.deleted && t.type && t.failed);
  const sending = local.filter((t) => !t.deleted && t.type && !t.failed).length;
  const n = all || motion === "still" || motion === "unknown" ? spots.length : 0;
  if (!n && !failed.length && !sending) return null;
  const link = "flex min-h-12 w-full items-center justify-between gap-3 text-left";
  return (
    <section className="rounded-2xl bg-sun-light px-4 py-2">
      {n > 0 && (
        <button type="button" onClick={openSpotList} className={link}>
          <span className="text-[17px] font-bold">{n === 1 ? "1 spot needs details" : `${n} spots need details`}</span>
          <span className="shrink-0 font-semibold text-sea-dark">{n === 1 ? "Look at it" : "Go through them"}</span>
        </button>
      )}
      {failed.map((t) => (
        <button key={t.client_id} type="button" onClick={() => openTip({ ...t, isNew: true })} className={link}>
          <span className="min-w-0 leading-snug">{t.place ? cap(t.place.split(",")[0]) : "Tip"}, {fmtDay(tipDay(t)).replace(",", "")}: not saved</span>
          <span className="shrink-0 font-semibold text-sea-dark">Check it</span>
        </button>
      ))}
      {sending > 0 && <p className="flex items-center gap-2 py-1.5 leading-snug"><Icon name="tip" size={20} />{sending === 1 ? "1 tip is" : `${sending} tips are`} on your phone and will be sent when there is signal.</p>}
    </section>
  );
}
